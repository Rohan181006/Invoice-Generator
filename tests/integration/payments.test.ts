import "./setup";

import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PaymentAllocationModel } from "@/models/payment-allocation.model";
import { InvoiceModel } from "@/models/invoice.model";
import { PaymentReceiptModel } from "@/models/payment-receipt.model";
import { RecipientModel } from "@/models/recipient.model";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { applyCreditToInvoices, getPaymentPageData, recordBatchPayment } from "@/services/payment.service";
import {
  resetMemoryMongo,
  startMemoryMongo,
  stopMemoryMongo,
} from "./setup";

describe("recipient payment receipts and credit", () => {
  let ctx: { tenantId: string; userId: string; role: "OWNER" };
  let recipientId: string;
  let invoiceIds: string[];

  beforeAll(async () => {
    await startMemoryMongo({ replicaSet: true });
  });

  afterAll(async () => {
    await stopMemoryMongo();
  });

  beforeEach(async () => {
    await resetMemoryMongo();
    const { createTenantWithOwner } = await import("@/services/tenant.service");
    const tenant = await createTenantWithOwner({
      companyName: "Payment Test Co",
      name: "Payment Owner",
      email: "payment-owner@example.com",
      password: "PaymentPassword1!",
    });
    ctx = {
      tenantId: tenant.tenant._id.toString(),
      userId: tenant.owner._id.toString(),
      role: "OWNER",
    };

    const recipient = await RecipientModel.create({
      tenantId: tenant.tenant._id,
      name: "Payment Client",
      address: {
        line1: "1 Payment Road",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "",
      phone: "",
    });
    recipientId = recipient._id.toString();
    invoiceIds = [];

    for (const [index, [invoiceDate, invoiceNumber, grandTotal]] of [
      ["2026-01-01", "INV-001", 10000],
      ["2026-02-01", "INV-002", 20000],
      ["2026-03-01", "INV-003", 30000],
    ].entries()) {
      const invoice = await InvoiceModel.create({
        tenantId: tenant.tenant._id,
        recipientId: recipient._id,
        status: "FINAL",
        paymentStatus: "UNPAID",
        invoiceNumber,
        invoiceDate: new Date(`${invoiceDate}T00:00:00.000Z`),
        placeOfSupplyStateCode: "07",
        gstType: "INTRA_STATE",
        gstTypeOverridden: false,
        recipientName: recipient.name,
        particulars: [],
        totals: {
          totalNonTaxable: 0,
          totalTaxable: grandTotal,
          totalCGST: 0,
          totalSGST: 0,
          totalIGST: 0,
          grandTotal,
          advancePaid: 0,
          balanceDue: grandTotal,
          amountInWords: "",
        },
        payments: [],
        createdBy: tenant.owner._id,
        isDeleted: false,
      });
      invoiceIds.push(invoice._id.toString());
      void index;
    }
  });

  it("records one receipt and allocates oldest selected invoice first", async () => {
    const result = await recordBatchPayment(ctx, {
      recipientId,
      invoiceIds: [...invoiceIds].reverse(),
      amountReceivedRupees: 150,
      paidAt: new Date("2026-12-01T00:00:00.000Z"),
      mode: "UPI",
      requestId: "batch-request-0001",
    });

    expect(result.allocations).toEqual([
      { invoiceId: invoiceIds[0], amountRupees: 100, balanceDueRupees: 0 },
      { invoiceId: invoiceIds[1], amountRupees: 50, balanceDueRupees: 150 },
    ]);
    expect(result.unallocatedCreditRupees).toBe(0);
    expect(await PaymentReceiptModel.countDocuments({ tenantId: ctx.tenantId })).toBe(1);
    expect(await PaymentAllocationModel.countDocuments({ tenantId: ctx.tenantId })).toBe(2);

    const paidInvoice = await InvoiceModel.findOne({ _id: invoiceIds[0], tenantId: ctx.tenantId }).lean();
    expect(paidInvoice?.paymentStatus).toBe("PAID");
    expect(paidInvoice?.totals.balanceDue).toBe(0);
    expect(paidInvoice?.payments).toHaveLength(1);
  });

  it("stores excess as recipient credit and applies it only after an explicit request", async () => {
    const receipt = await recordBatchPayment(ctx, {
      recipientId,
      invoiceIds: [invoiceIds[0]!],
      amountReceivedRupees: 150,
      paidAt: new Date("2026-12-02T00:00:00.000Z"),
      mode: "NEFT",
      requestId: "batch-request-0002",
    });
    expect(receipt.unallocatedCreditRupees).toBe(50);
    expect(
      (
        await InvoiceModel.findOne({ _id: invoiceIds[1], tenantId: ctx.tenantId }).lean()
      )?.totals.balanceDue,
    ).toBe(20000);
    expect((await getPaymentPageData(ctx, recipientId)).availableCreditRupees).toBe(50);

    const applied = await applyCreditToInvoices(ctx, {
      recipientId,
      invoiceIds: [invoiceIds[1]!],
      requestId: "credit-request-0001",
    });
    expect(applied).toEqual({
      allocations: [{ invoiceId: invoiceIds[1], amountRupees: 50, balanceDueRupees: 150 }],
      remainingCreditRupees: 0,
    });
    expect((await getPaymentPageData(ctx, recipientId)).availableCreditRupees).toBe(0);
  });

  it("replays identical receipt requests and rejects changed request payloads", async () => {
    const input = {
      recipientId,
      invoiceIds: [invoiceIds[0]!],
      amountReceivedRupees: 100,
      paidAt: new Date("2026-12-03T00:00:00.000Z"),
      mode: "CASH" as const,
      requestId: "batch-request-0003",
    };
    const [first, replay] = await Promise.all([
      recordBatchPayment(ctx, input),
      recordBatchPayment(ctx, input),
    ]);
    expect(replay.receiptId).toBe(first.receiptId);
    expect(await PaymentReceiptModel.countDocuments({ tenantId: ctx.tenantId })).toBe(1);

    await expect(
      recordBatchPayment(ctx, { ...input, amountReceivedRupees: 99 }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("does not let concurrent explicit applications spend the same recipient credit twice", async () => {
    await recordBatchPayment(ctx, {
      recipientId,
      invoiceIds: [invoiceIds[0]!],
      amountReceivedRupees: 150,
      paidAt: new Date("2026-12-04T00:00:00.000Z"),
      mode: "NEFT",
      requestId: "batch-request-0004",
    });

    const results = await Promise.allSettled([
      applyCreditToInvoices(ctx, {
        recipientId,
        invoiceIds: [invoiceIds[1]!],
        requestId: "credit-request-0002",
      }),
      applyCreditToInvoices(ctx, {
        recipientId,
        invoiceIds: [invoiceIds[2]!],
        requestId: "credit-request-0003",
      }),
    ]);

    const applied = results
      .filter((result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof applyCreditToInvoices>>> =>
        result.status === "fulfilled",
      )
      .reduce(
        (sum, result) =>
          sum + result.value.allocations.reduce((subtotal, allocation) => subtotal + allocation.amountRupees, 0),
        0,
      );
    expect(applied).toBeLessThanOrEqual(50);
    expect((await getPaymentPageData(ctx, recipientId)).availableCreditRupees).toBeGreaterThanOrEqual(0);
  });

  it("keeps legacy exceptions readable and blocks writes only for affected invoices", async () => {
    const sourcePaymentId = new Types.ObjectId();
    await InvoiceModel.updateOne(
      { _id: invoiceIds[0], tenantId: ctx.tenantId },
      {
        $set: {
          paymentMigrationState: "EXCEPTION",
          paymentMigrationError: "Legacy payment amount does not match balance",
          payments: [
            {
              _id: sourcePaymentId,
              requestId: "legacy-payment-one",
              auditPending: false,
              recordedAt: new Date("2026-11-01T00:00:00.000Z"),
              amount: 1000,
              paidAt: new Date("2026-11-01T00:00:00.000Z"),
              mode: "CASH",
              reference: "LEGACY-1",
              note: "Legacy history",
              recordedBy: new Types.ObjectId(ctx.userId),
            },
          ],
        },
      },
    );
    const migratedReceipt = await PaymentReceiptModel.create({
      tenantId: new Types.ObjectId(ctx.tenantId),
      recipientId: new Types.ObjectId(recipientId),
      amountReceived: 1000,
      unallocatedCredit: 0,
      paidAt: new Date("2026-11-01T00:00:00.000Z"),
      mode: "CASH",
      reference: "LEGACY-1",
      note: "Legacy history",
      requestId: `legacy-${invoiceIds[0]}-${sourcePaymentId.toString()}`,
      requestFingerprint: `legacy:${invoiceIds[0]}:${sourcePaymentId.toString()}`,
      selectedInvoiceIds: [new Types.ObjectId(invoiceIds[0]!)],
      recordedBy: new Types.ObjectId(ctx.userId),
      source: "MIGRATION",
    });
    await PaymentAllocationModel.create({
      tenantId: new Types.ObjectId(ctx.tenantId),
      recipientId: new Types.ObjectId(recipientId),
      receiptId: migratedReceipt._id,
      invoiceId: new Types.ObjectId(invoiceIds[0]!),
      amount: 1000,
      balanceAfter: 9000,
      sourcePaymentId,
    });

    const data = await getPaymentPageData(ctx, recipientId);
    expect(data.receipts).toHaveLength(1);
    expect(data.receipts[0]).toMatchObject({
      reference: "LEGACY-1",
      amountReceivedRupees: 10,
    });
    await expect(
      recordBatchPayment(ctx, {
        recipientId,
        invoiceIds: [invoiceIds[0]!],
        amountReceivedRupees: 5,
        paidAt: new Date("2026-12-05T00:00:00.000Z"),
        mode: "UPI",
        requestId: "batch-request-0005",
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await recordBatchPayment(ctx, {
      recipientId,
      invoiceIds: [invoiceIds[1]!],
      amountReceivedRupees: 5,
      paidAt: new Date("2026-12-05T00:00:00.000Z"),
      mode: "UPI",
      requestId: "batch-request-0006",
    });
    expect((await getPaymentPageData(ctx, recipientId)).receipts).toHaveLength(2);
  });

  it("keeps archived recipient credit and receipts readable but blocks writes", async () => {
    await recordBatchPayment(ctx, {
      recipientId,
      invoiceIds: [invoiceIds[0]!],
      amountReceivedRupees: 150,
      paidAt: new Date("2026-12-06T00:00:00.000Z"),
      mode: "CASH",
      requestId: "batch-request-0007",
    });
    await RecipientModel.updateOne(
      { _id: recipientId, tenantId: ctx.tenantId },
      { $set: { archivedAt: new Date("2026-12-07T00:00:00.000Z") } },
    );

    const data = await getPaymentPageData(ctx, recipientId);
    expect(data.availableCreditRupees).toBe(50);
    expect(data.receipts).toHaveLength(1);
    await expect(
      applyCreditToInvoices(ctx, {
        recipientId,
        invoiceIds: [invoiceIds[1]!],
        requestId: "credit-request-0004",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      recordBatchPayment(ctx, {
        recipientId,
        invoiceIds: [invoiceIds[1]!],
        amountReceivedRupees: 10,
        paidAt: new Date("2026-12-07T00:00:00.000Z"),
        mode: "CASH",
        requestId: "batch-request-0008",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects payment writes for non-admin roles", async () => {
    await expect(
      recordBatchPayment({ ...ctx, role: "STAFF" }, {
        recipientId,
        invoiceIds: [invoiceIds[0]!],
        amountReceivedRupees: 10,
        paidAt: new Date("2026-12-08T00:00:00.000Z"),
        mode: "CASH",
        requestId: "batch-request-0009",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});
