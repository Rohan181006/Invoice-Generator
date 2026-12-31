import { createHash } from "node:crypto";
import { Types, type HydratedDocument } from "mongoose";
import { dashboardTag, invoicesTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { paiseToRupees, rupeesToPaise } from "@/lib/gst/money";
import { allocateOldestFirst } from "@/lib/payments/allocation";
import { requireRole } from "@/lib/tenancy/context";
import type { TenantContext } from "@/lib/tenancy/types";
import {
  InvoiceModel,
  type IInvoice,
  type IInvoicePayment,
  type PaymentMode,
  type PaymentStatus,
} from "@/models/invoice.model";
import { PaymentAllocationModel } from "@/models/payment-allocation.model";
import { PaymentCreditApplicationModel } from "@/models/payment-credit-application.model";
import { PaymentReceiptModel } from "@/models/payment-receipt.model";
import { RecipientModel } from "@/models/recipient.model";
import { derivePaymentStatus } from "./invoice-lifecycle.service";
import { writeAuditLog } from "./audit.service";

export type BatchPaymentInput = {
  recipientId: string;
  invoiceIds: string[];
  amountReceivedRupees: number;
  paidAt: Date;
  mode: PaymentMode;
  reference?: string;
  note?: string;
  requestId: string;
};

export type PaymentPageData = {
  recipientId: string;
  availableCreditRupees: number;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    invoiceDate: string;
    grandTotalRupees: number;
    amountPaidRupees: number;
    balanceDueRupees: number;
    paymentStatus: PaymentStatus;
  }>;
  receipts: Array<{
    id: string;
    amountReceivedRupees: number;
    allocatedRupees: number;
    unallocatedCreditRupees: number;
    paidAt: string;
    mode: string;
    reference: string;
    note: string;
    allocations: Array<{ invoiceId: string; invoiceNumber: string; amountRupees: number }>;
  }>;
};

export type PaymentsOverview = {
  totals: {
    totalInvoicedRupees: number;
    receivedRupees: number;
    outstandingRupees: number;
  };
  recipients: Array<{
    recipientId: string;
    recipientName: string;
    invoiceCount: number;
    totalInvoicedRupees: number;
    receivedRupees: number;
    outstandingRupees: number;
    availableCreditRupees: number;
    status: "PAID" | "PARTIAL" | "UNPAID" | "NO_INVOICES";
  }>;
};

function fingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function tenantId(ctx: TenantContext): Types.ObjectId {
  return new Types.ObjectId(ctx.tenantId);
}

function toPaiseAmount(amountRupees: number): number {
  if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
    throw new ValidationError("Enter a positive payment amount");
  }
  const amountPaise = rupeesToPaise(amountRupees);
  if (paiseToRupees(amountPaise) !== amountRupees) {
    throw new ValidationError("Enter a payment amount with at most two decimal places");
  }
  return amountPaise;
}

function normalizeInvoiceIds(invoiceIds: string[]): string[] {
  const ids = [...new Set(invoiceIds)];
  if (ids.length === 0) throw new ValidationError("Select at least one invoice");
  if (ids.length !== invoiceIds.length) throw new ValidationError("Each invoice can be selected only once");
  return ids;
}

function isArchivedRecipient(recipient: { archivedAt?: Date }): boolean {
  return Boolean(recipient.archivedAt);
}

function invoicePaidPaise(invoice: Pick<IInvoice, "totals" | "payments">): number {
  return invoice.totals.advancePaid + (invoice.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);
}

function receiptResult(
  receiptId: Types.ObjectId,
  allocations: Array<{
    invoiceId: Types.ObjectId | string;
    amount: number;
    balanceAfter: number;
  }>,
  unallocatedCredit: number,
) {
  return {
    receiptId: receiptId.toString(),
    allocations: allocations.map((allocation) => ({
      invoiceId: allocation.invoiceId.toString(),
      amountRupees: paiseToRupees(allocation.amount),
      balanceDueRupees: paiseToRupees(allocation.balanceAfter),
    })),
    unallocatedCreditRupees: paiseToRupees(unallocatedCredit),
  };
}

function invalidatePaymentCaches(ctx: TenantContext): void {
  safeRevalidateTag(dashboardTag(ctx.tenantId));
  safeRevalidateTag(invoicesTag(ctx.tenantId));
}

function toInvoiceNumber(invoice: Pick<IInvoice, "_id" | "invoiceNumber">): string {
  return invoice.invoiceNumber || invoice._id.toString();
}

function sortForAllocation(invoices: IInvoice[]) {
  return invoices.map((invoice) => ({
    id: invoice._id.toString(),
    invoiceNumber: toInvoiceNumber(invoice),
    invoiceDate: invoice.invoiceDate,
    grandTotalRupees: paiseToRupees(invoice.totals.grandTotal),
    amountPaidRupees: paiseToRupees(invoicePaidPaise(invoice)),
  }));
}

async function loadSelectedInvoices(
  session: import("mongoose").ClientSession,
  ctx: TenantContext,
  recipientObjectId: Types.ObjectId,
  requestedIds: string[],
): Promise<Array<HydratedDocument<IInvoice>>> {
  const objectIds = requestedIds.map((id) => {
    if (!Types.ObjectId.isValid(id)) throw new ValidationError("Invalid invoice ID");
    return new Types.ObjectId(id);
  });
  const invoices = await InvoiceModel.find({
    _id: { $in: objectIds },
    tenantId: tenantId(ctx),
  }).session(session);
  if (invoices.length !== objectIds.length) {
    throw new NotFoundError("One or more invoices were not found");
  }

  const byId = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
  const ordered = requestedIds.map((id) => byId.get(id)).filter((invoice) => invoice !== undefined);
  if (ordered.some((invoice) => !invoice.recipientId.equals(recipientObjectId))) {
    throw new ValidationError("All selected invoices must belong to the selected recipient");
  }
  for (const invoice of ordered) {
    if (invoice.isDeleted) throw new ValidationError("Deleted invoices cannot receive payments");
    if (invoice.status === "CANCELLED") throw new ValidationError("Cancelled invoices cannot receive payments");
    if (invoice.status !== "FINAL") throw new ValidationError("Only finalized invoices can receive payments");
    if (invoice.paymentMigrationState === "EXCEPTION") {
      throw new ValidationError(invoice.paymentMigrationError || "Resolve payment history before recording payments");
    }
    if (invoice.payments.length > 0 && invoice.paymentMigrationState !== "MIGRATED") {
      throw new ValidationError("Migrate this invoice's legacy payment history before recording payments");
    }
  }
  return ordered;
}

async function availableCreditPaise(
  session: import("mongoose").ClientSession,
  ctx: TenantContext,
  recipientObjectId: Types.ObjectId,
): Promise<number> {
  const tenant = tenantId(ctx);
  const [receipts, applications] = await Promise.all([
    PaymentReceiptModel.find({ tenantId: tenant, recipientId: recipientObjectId }).session(session).lean(),
    PaymentCreditApplicationModel.find({ tenantId: tenant, recipientId: recipientObjectId })
      .session(session)
      .lean(),
  ]);
  return Math.max(
    0,
    receipts.reduce((sum, receipt) => sum + receipt.unallocatedCredit, 0) -
      applications.reduce((sum, application) => sum + application.amountApplied, 0),
  );
}

export async function recordBatchPayment(
  ctx: TenantContext,
  input: BatchPaymentInput,
): Promise<{
  receiptId: string;
  allocations: Array<{ invoiceId: string; amountRupees: number; balanceDueRupees: number }>;
  unallocatedCreditRupees: number;
}> {
  requireRole(ctx, "ADMIN");
  await connectToDatabase();
  const amountPaise = toPaiseAmount(input.amountReceivedRupees);
  const invoiceIds = normalizeInvoiceIds(input.invoiceIds);
  const recipientObjectId = new Types.ObjectId(input.recipientId);
  if (!Types.ObjectId.isValid(input.recipientId)) throw new ValidationError("Invalid recipient ID");
  if (!input.requestId.trim()) throw new ValidationError("Payment request ID is required");
  if (!(input.paidAt instanceof Date) || !Number.isFinite(input.paidAt.getTime())) {
    throw new ValidationError("Enter a valid payment date");
  }
  const reference = input.reference?.trim() ?? "";
  const note = input.note?.trim() ?? "";
  const orderedIds = [...invoiceIds].sort();
  const requestFingerprint = fingerprint({
    recipientId: recipientObjectId.toString(),
    invoiceIds: orderedIds,
    amountPaise,
    paidAt: input.paidAt.toISOString(),
    mode: input.mode,
    reference,
    note,
  });
  const session = await InvoiceModel.startSession();
  let result:
    | {
        receiptId: Types.ObjectId;
        allocations: Array<{ invoiceId: Types.ObjectId; amount: number; balanceAfter: number }>;
        unallocatedCredit: number;
        payments: Array<{ invoiceId: Types.ObjectId; payment: IInvoicePayment }>;
        replayed: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const existing = await PaymentReceiptModel.findOne({
        tenantId: tenantId(ctx),
        requestId: input.requestId,
      })
        .session(session)
        .lean();
      if (existing) {
        if (existing.requestFingerprint !== requestFingerprint) {
          throw new ConflictError("This payment request ID was already used with different details");
        }
        const existingAllocations = await PaymentAllocationModel.find({
          tenantId: tenantId(ctx),
          receiptId: existing._id,
        })
          .session(session)
          .lean();
        const existingInvoices = await InvoiceModel.find({
          _id: { $in: existing.selectedInvoiceIds },
          tenantId: tenantId(ctx),
        })
          .session(session);
        const pendingPayments = existingInvoices.flatMap((invoice) =>
          invoice.payments
            .filter((payment) => payment.requestId === `${input.requestId}:${invoice._id.toString()}`)
            .map((payment) => ({ invoiceId: invoice._id, payment })),
        );
        result = {
          receiptId: existing._id,
          allocations: existingAllocations.map((allocation) => ({
            invoiceId: allocation.invoiceId,
            amount: allocation.amount,
            balanceAfter: allocation.balanceAfter,
          })),
          unallocatedCredit: existing.unallocatedCredit,
          payments: pendingPayments,
          replayed: true,
        };
        return;
      }

      const recipient = await RecipientModel.findOne({
        _id: recipientObjectId,
        tenantId: tenantId(ctx),
      }).session(session);
      if (!recipient) throw new NotFoundError("Recipient not found");
      if (isArchivedRecipient(recipient)) throw new ValidationError("Reactivate this recipient before recording payments");

      const invoices = await loadSelectedInvoices(session, ctx, recipientObjectId, invoiceIds);
      const planned = allocateOldestFirst(sortForAllocation(invoices), input.amountReceivedRupees);
      const invoiceById = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
      const receiptId = new Types.ObjectId();
      const receipt = {
        _id: receiptId,
        tenantId: tenantId(ctx),
        recipientId: recipientObjectId,
        amountReceived: amountPaise,
        unallocatedCredit: rupeesToPaise(planned.unallocatedCreditRupees),
        paidAt: input.paidAt,
        mode: input.mode,
        reference,
        note,
        requestId: input.requestId,
        requestFingerprint,
        selectedInvoiceIds: invoices.map((invoice) => invoice._id),
        recordedBy: new Types.ObjectId(ctx.userId),
        source: "APP" as const,
      };
      await PaymentReceiptModel.create([receipt], { session });

      const allocationDocs: Array<{
        tenantId: Types.ObjectId;
        recipientId: Types.ObjectId;
        receiptId: Types.ObjectId;
        invoiceId: Types.ObjectId;
        amount: number;
        balanceAfter: number;
      }> = [];
      const payments: Array<{ invoiceId: Types.ObjectId; payment: IInvoicePayment }> = [];
      const applied: Array<{ invoiceId: Types.ObjectId; amount: number; balanceAfter: number }> = [];

      for (const plannedAllocation of planned.allocations) {
        const invoice = invoiceById.get(plannedAllocation.invoiceId);
        if (!invoice) throw new Error("Allocated invoice was not loaded");
        const amount = rupeesToPaise(plannedAllocation.amountRupees);
        const balanceAfter = rupeesToPaise(plannedAllocation.balanceAfterRupees);
        const payment: IInvoicePayment = {
          _id: new Types.ObjectId(),
          requestId: `${input.requestId}:${invoice._id.toString()}`,
          auditPending: true,
          recordedAt: new Date(),
          amount,
          paidAt: input.paidAt,
          mode: input.mode,
          reference,
          note,
          recordedBy: new Types.ObjectId(ctx.userId),
        };
        const paidAfter = invoicePaidPaise(invoice) + amount;
        const updated = await InvoiceModel.findOneAndUpdate(
          {
            _id: invoice._id,
            tenantId: tenantId(ctx),
            status: "FINAL",
            isDeleted: false,
            "totals.balanceDue": invoice.totals.balanceDue,
          },
          {
            $push: { payments: payment },
            $set: {
              "totals.balanceDue": balanceAfter,
              paymentStatus: derivePaymentStatus(invoice.totals.grandTotal, paidAfter),
              paymentMigrationState: "MIGRATED",
            },
          },
          { new: true, runValidators: true, session },
        );
        if (!updated) throw new ConflictError("An invoice changed while recording payment; retry the request");
        allocationDocs.push({
          tenantId: tenantId(ctx),
          recipientId: recipientObjectId,
          receiptId,
          invoiceId: invoice._id,
          amount,
          balanceAfter,
        });
        applied.push({ invoiceId: invoice._id, amount, balanceAfter });
        payments.push({ invoiceId: invoice._id, payment });
      }

      if (allocationDocs.length > 0) {
        await PaymentAllocationModel.insertMany(allocationDocs, { session });
      }
      result = {
        receiptId,
        allocations: applied,
        unallocatedCredit: rupeesToPaise(planned.unallocatedCreditRupees),
        payments,
        replayed: false,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) throw new Error("Payment transaction did not return a result");
  if (!result.replayed) {
    invalidatePaymentCaches(ctx);
  }
  for (const item of result.payments) {
    if (!item.payment.auditPending) continue;
    try {
      await writeAuditLog(
        {
          tenantId: ctx.tenantId,
          userId: item.payment.recordedBy.toString(),
          action: "RECORD_PAYMENT",
          entity: "Invoice",
          entityId: item.invoiceId.toString(),
          metadata: { amount: item.payment.amount, mode: item.payment.mode, receiptId: result.receiptId.toString() },
        },
        { id: item.payment._id.toString(), timestamp: item.payment.recordedAt },
      );
      await InvoiceModel.updateOne(
        {
          _id: item.invoiceId,
          tenantId: tenantId(ctx),
          "payments._id": item.payment._id,
        },
        { $set: { "payments.$.auditPending": false } },
        { timestamps: false },
      );
    } catch {
      console.error("Payment audit delivery deferred", {
        invoiceId: item.invoiceId.toString(),
        paymentId: item.payment._id.toString(),
      });
    }
  }
  return receiptResult(result.receiptId, result.allocations, result.unallocatedCredit);
}

export async function applyCreditToInvoices(
  ctx: TenantContext,
  input: { recipientId: string; invoiceIds: string[]; requestId: string },
): Promise<{
  allocations: Array<{ invoiceId: string; amountRupees: number; balanceDueRupees: number }>;
  remainingCreditRupees: number;
}> {
  requireRole(ctx, "ADMIN");
  await connectToDatabase();
  const invoiceIds = normalizeInvoiceIds(input.invoiceIds);
  if (!Types.ObjectId.isValid(input.recipientId)) throw new ValidationError("Invalid recipient ID");
  if (!input.requestId.trim()) throw new ValidationError("Credit request ID is required");
  const recipientObjectId = new Types.ObjectId(input.recipientId);
  const requestFingerprint = fingerprint({
    recipientId: recipientObjectId.toString(),
    invoiceIds: [...invoiceIds].sort(),
  });
  const session = await InvoiceModel.startSession();
  let result:
    | {
        allocations: Array<{ invoiceId: Types.ObjectId; amount: number; balanceAfter: number }>;
        remainingCredit: number;
        payments: Array<{ invoiceId: Types.ObjectId; payment: IInvoicePayment }>;
        applicationId: Types.ObjectId;
        auditPending: boolean;
        replayed: boolean;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const existing = await PaymentCreditApplicationModel.findOne({
        tenantId: tenantId(ctx),
        requestId: input.requestId,
      })
        .session(session)
        .lean();
      if (existing) {
        if (existing.requestFingerprint !== requestFingerprint) {
          throw new ConflictError("This credit request ID was already used with different details");
        }
        const oldAllocations = await PaymentAllocationModel.find({
          tenantId: tenantId(ctx),
          creditApplicationId: existing._id,
        })
          .session(session)
          .lean();
        result = {
          allocations: oldAllocations.map((allocation) => ({
            invoiceId: allocation.invoiceId,
            amount: allocation.amount,
            balanceAfter: allocation.balanceAfter,
          })),
          remainingCredit: existing.remainingCreditAfter,
          payments: [],
          applicationId: existing._id,
          auditPending: existing.auditPending,
          replayed: true,
        };
        return;
      }

      const recipient = await RecipientModel.findOne({
        _id: recipientObjectId,
        tenantId: tenantId(ctx),
      }).session(session);
      if (!recipient) throw new NotFoundError("Recipient not found");
      if (isArchivedRecipient(recipient)) throw new ValidationError("Reactivate this recipient before applying credit");
      const creditLock = await RecipientModel.updateOne(
        { _id: recipientObjectId, tenantId: tenantId(ctx) },
        { $inc: { paymentCreditRevision: 1 } },
        { session },
      );
      if (creditLock.matchedCount !== 1) throw new NotFoundError("Recipient not found");
      const invoices = await loadSelectedInvoices(session, ctx, recipientObjectId, invoiceIds);
      const available = await availableCreditPaise(session, ctx, recipientObjectId);
      if (available <= 0) throw new ValidationError("No recipient credit is available");
      const planned = allocateOldestFirst(sortForAllocation(invoices), paiseToRupees(available));
      if (planned.allocations.length === 0) {
        throw new ValidationError("Selected invoices have no outstanding balance");
      }
      const invoiceById = new Map(invoices.map((invoice) => [invoice._id.toString(), invoice]));
      const applicationId = new Types.ObjectId();
      const amountApplied = available - rupeesToPaise(planned.unallocatedCreditRupees);
      const remainingCredit = rupeesToPaise(planned.unallocatedCreditRupees);
      const application = {
        _id: applicationId,
        tenantId: tenantId(ctx),
        recipientId: recipientObjectId,
        requestId: input.requestId,
        requestFingerprint,
        invoiceIds: invoices.map((invoice) => invoice._id),
        amountApplied,
        remainingCreditAfter: remainingCredit,
        recordedBy: new Types.ObjectId(ctx.userId),
        auditPending: true,
      };
      await PaymentCreditApplicationModel.create([application], { session });

      const allocationDocs: Array<{
        tenantId: Types.ObjectId;
        recipientId: Types.ObjectId;
        creditApplicationId: Types.ObjectId;
        invoiceId: Types.ObjectId;
        amount: number;
        balanceAfter: number;
      }> = [];
      const payments: Array<{ invoiceId: Types.ObjectId; payment: IInvoicePayment }> = [];
      const applied: Array<{ invoiceId: Types.ObjectId; amount: number; balanceAfter: number }> = [];
      for (const allocation of planned.allocations) {
        const invoice = invoiceById.get(allocation.invoiceId);
        if (!invoice) throw new Error("Allocated invoice was not loaded");
        const amount = rupeesToPaise(allocation.amountRupees);
        const balanceAfter = rupeesToPaise(allocation.balanceAfterRupees);
        const payment: IInvoicePayment = {
          _id: new Types.ObjectId(),
          requestId: `${input.requestId}:${invoice._id.toString()}`,
          auditPending: true,
          recordedAt: new Date(),
          amount,
          paidAt: new Date(),
          mode: "OTHER",
          reference: "Recipient credit",
          note: `Applied recipient credit (${input.requestId})`,
          recordedBy: new Types.ObjectId(ctx.userId),
        };
        const updated = await InvoiceModel.findOneAndUpdate(
          {
            _id: invoice._id,
            tenantId: tenantId(ctx),
            status: "FINAL",
            isDeleted: false,
            "totals.balanceDue": invoice.totals.balanceDue,
          },
          {
            $push: { payments: payment },
            $set: {
              "totals.balanceDue": balanceAfter,
              paymentStatus: derivePaymentStatus(
                invoice.totals.grandTotal,
                invoicePaidPaise(invoice) + amount,
              ),
              paymentMigrationState: "MIGRATED",
            },
          },
          { new: true, runValidators: true, session },
        );
        if (!updated) throw new ConflictError("An invoice changed while applying credit; retry the request");
        allocationDocs.push({
          tenantId: tenantId(ctx),
          recipientId: recipientObjectId,
          creditApplicationId: applicationId,
          invoiceId: invoice._id,
          amount,
          balanceAfter,
        });
        applied.push({ invoiceId: invoice._id, amount, balanceAfter });
        payments.push({ invoiceId: invoice._id, payment });
      }
      if (allocationDocs.length > 0) {
        await PaymentAllocationModel.insertMany(allocationDocs, { session });
      }
      result = {
        allocations: applied,
        remainingCredit,
        payments,
        applicationId,
        auditPending: true,
        replayed: false,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) throw new Error("Credit transaction did not return a result");
  if (!result.replayed) {
    invalidatePaymentCaches(ctx);
  }
  if (result.auditPending) {
    try {
      await writeAuditLog(
        {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "APPLY_PAYMENT_CREDIT",
          entity: "Recipient",
          entityId: input.recipientId,
          metadata: {
            applicationId: result.applicationId.toString(),
            amountApplied: result.allocations.reduce(
              (sum, allocation) => sum + rupeesToPaise(allocation.amount),
              0,
            ),
          },
        },
        { id: result.applicationId.toString() },
      );
      await PaymentCreditApplicationModel.updateOne(
        { _id: result.applicationId, tenantId: tenantId(ctx), auditPending: true },
        { $set: { auditPending: false } },
        { timestamps: false },
      );
    } catch {
      console.error("Payment credit audit delivery deferred", {
        applicationId: result.applicationId.toString(),
      });
    }
  }
  if (!result.replayed) {
    for (const item of result.payments) {
      await InvoiceModel.updateOne(
        {
          _id: item.invoiceId,
          tenantId: tenantId(ctx),
          "payments._id": item.payment._id,
        },
        { $set: { "payments.$.auditPending": false } },
        { timestamps: false },
      );
    }
  }
  return {
    allocations: result.allocations.map((allocation) => ({
      invoiceId: allocation.invoiceId.toString(),
      amountRupees: paiseToRupees(allocation.amount),
      balanceDueRupees: paiseToRupees(allocation.balanceAfter),
    })),
    remainingCreditRupees: paiseToRupees(result.remainingCredit),
  };
}

export async function getPaymentPageData(
  ctx: TenantContext,
  recipientId: string,
): Promise<PaymentPageData> {
  await connectToDatabase();
  if (!Types.ObjectId.isValid(recipientId)) throw new ValidationError("Invalid recipient ID");
  const recipientObjectId = new Types.ObjectId(recipientId);
  const tenant = tenantId(ctx);
  const recipient = await RecipientModel.findOne({ _id: recipientObjectId, tenantId: tenant }).lean();
  if (!recipient) throw new NotFoundError("Recipient not found");

  const [invoices, receipts, applications, legacyInvoices] = await Promise.all([
    InvoiceModel.find({
      tenantId: tenant,
      recipientId: recipientObjectId,
      status: "FINAL",
      isDeleted: false,
    })
      .sort({ invoiceDate: 1, invoiceNumber: 1, _id: 1 })
      .lean(),
    PaymentReceiptModel.find({ tenantId: tenant, recipientId: recipientObjectId })
      .sort({ paidAt: -1, _id: -1 })
      .lean(),
    PaymentCreditApplicationModel.find({ tenantId: tenant, recipientId: recipientObjectId }).lean(),
    InvoiceModel.find({
      tenantId: tenant,
      recipientId: recipientObjectId,
      paymentMigrationState: { $ne: "MIGRATED" },
      "payments.0": { $exists: true },
    }).lean(),
  ]);
  const receiptIds = receipts.map((receipt) => receipt._id);
  const allocations = receiptIds.length
    ? await PaymentAllocationModel.find({ tenantId: tenant, receiptId: { $in: receiptIds } }).lean()
    : [];
  const legacyInvoiceIds = legacyInvoices.map((invoice) => invoice._id);
  const migratedLegacyAllocations = legacyInvoiceIds.length
    ? await PaymentAllocationModel.find({
        tenantId: tenant,
        invoiceId: { $in: legacyInvoiceIds },
        sourcePaymentId: { $exists: true },
      })
        .select("sourcePaymentId")
        .lean()
    : [];
  const migratedLegacyPaymentIds = new Set(
    migratedLegacyAllocations.map((allocation) => allocation.sourcePaymentId?.toString()).filter(Boolean),
  );
  const allocationInvoiceIds = allocations.map((allocation) => allocation.invoiceId);
  const allAllocationInvoices = allocationInvoiceIds.length
    ? await InvoiceModel.find({ tenantId: tenant, _id: { $in: allocationInvoiceIds } })
        .select("_id invoiceNumber")
        .lean()
    : [];
  const invoiceNumbers = new Map([
    ...allAllocationInvoices.map((invoice) => [invoice._id.toString(), toInvoiceNumber(invoice as unknown as IInvoice)] as const),
    ...invoices.map((invoice) => [invoice._id.toString(), toInvoiceNumber(invoice as unknown as IInvoice)] as const),
  ]);
  const allocationsByReceipt = new Map<string, typeof allocations>();
  for (const allocation of allocations) {
    const receiptId = allocation.receiptId?.toString();
    if (!receiptId) continue;
    const items = allocationsByReceipt.get(receiptId) ?? [];
    items.push(allocation);
    allocationsByReceipt.set(receiptId, items);
  }

  const availableCreditPaiseTotal = Math.max(
    0,
    receipts.reduce((sum, receipt) => sum + receipt.unallocatedCredit, 0) -
      applications.reduce((sum, application) => sum + application.amountApplied, 0),
  );
  const receiptRows: PaymentPageData["receipts"] = receipts.map((receipt) => {
    const receiptAllocations = allocationsByReceipt.get(receipt._id.toString()) ?? [];
    return {
      id: receipt._id.toString(),
      amountReceivedRupees: paiseToRupees(receipt.amountReceived),
      allocatedRupees: paiseToRupees(
        receiptAllocations.reduce((sum, allocation) => sum + allocation.amount, 0),
      ),
      unallocatedCreditRupees: paiseToRupees(receipt.unallocatedCredit),
      paidAt: receipt.paidAt.toISOString(),
      mode: receipt.mode,
      reference: receipt.reference,
      note: receipt.note,
      allocations: receiptAllocations.map((allocation) => ({
        invoiceId: allocation.invoiceId.toString(),
        invoiceNumber: invoiceNumbers.get(allocation.invoiceId.toString()) ?? allocation.invoiceId.toString(),
        amountRupees: paiseToRupees(allocation.amount),
      })),
    };
  });
  for (const invoice of legacyInvoices) {
    for (const payment of invoice.payments) {
      if (migratedLegacyPaymentIds.has(payment._id.toString())) continue;
      receiptRows.push({
        id: `legacy:${invoice._id.toString()}:${payment._id.toString()}`,
        amountReceivedRupees: paiseToRupees(payment.amount),
        allocatedRupees: paiseToRupees(payment.amount),
        unallocatedCreditRupees: 0,
        paidAt: new Date(payment.paidAt).toISOString(),
        mode: payment.mode,
        reference: payment.reference ?? "",
        note: payment.note ?? "Legacy payment",
        allocations: [{
          invoiceId: invoice._id.toString(),
          invoiceNumber: toInvoiceNumber(invoice as unknown as IInvoice),
          amountRupees: paiseToRupees(payment.amount),
        }],
      });
    }
  }
  receiptRows.sort((left, right) => right.paidAt.localeCompare(left.paidAt) || right.id.localeCompare(left.id));

  return {
    recipientId,
    availableCreditRupees: paiseToRupees(availableCreditPaiseTotal),
    invoices: invoices.map((invoice) => {
      const paid = invoicePaidPaise(invoice as unknown as IInvoice);
      const balance = Math.max(0, invoice.totals.grandTotal - paid);
      return {
        id: invoice._id.toString(),
        invoiceNumber: toInvoiceNumber(invoice as unknown as IInvoice),
        invoiceDate: invoice.invoiceDate.toISOString(),
        grandTotalRupees: paiseToRupees(invoice.totals.grandTotal),
        amountPaidRupees: paiseToRupees(paid),
        balanceDueRupees: paiseToRupees(balance),
        paymentStatus: derivePaymentStatus(invoice.totals.grandTotal, paid),
      };
    }),
    receipts: receiptRows,
  };
}

export async function getPaymentsOverview(ctx: TenantContext): Promise<PaymentsOverview> {
  await connectToDatabase();
  const tenant = tenantId(ctx);
  const [recipients, invoices, receipts, applications] = await Promise.all([
    RecipientModel.find({ tenantId: tenant })
      .select("_id name archivedAt")
      .sort({ name: 1, _id: 1 })
      .lean(),
    InvoiceModel.find({
      tenantId: tenant,
      status: "FINAL",
      isDeleted: false,
    })
      .select("_id recipientId invoiceNumber totals.grandTotal totals.advancePaid payments paymentMigrationState")
      .lean(),
    PaymentReceiptModel.find({ tenantId: tenant })
      .select("recipientId amountReceived unallocatedCredit")
      .lean(),
    PaymentCreditApplicationModel.find({ tenantId: tenant })
      .select("recipientId amountApplied")
      .lean(),
  ]);

  const recipientTotals = new Map<
    string,
    {
      invoiceCount: number;
      invoiced: number;
      advancePaid: number;
      embeddedPayments: number;
      outstanding: number;
      paidInvoices: number;
      hasInvoicePayments: boolean;
    }
  >();
  for (const recipient of recipients) {
    recipientTotals.set(recipient._id.toString(), {
      invoiceCount: 0,
      invoiced: 0,
      advancePaid: 0,
      embeddedPayments: 0,
      outstanding: 0,
      paidInvoices: 0,
      hasInvoicePayments: false,
    });
  }

  const legacyPaymentIds = invoices
    .filter((invoice) => invoice.paymentMigrationState !== "MIGRATED")
    .flatMap((invoice) => invoice.payments.map((payment) => payment._id));
  const migratedAllocations = legacyPaymentIds.length
    ? await PaymentAllocationModel.find({
        tenantId: tenant,
        sourcePaymentId: { $in: legacyPaymentIds },
      })
        .select("sourcePaymentId")
        .lean()
    : [];
  const migratedPaymentIds = new Set(
    migratedAllocations.map((allocation) => allocation.sourcePaymentId?.toString()).filter(Boolean),
  );

  let totalInvoicedPaise = 0;
  let outstandingPaise = 0;
  for (const invoice of invoices) {
    const recipient = recipientTotals.get(invoice.recipientId.toString());
    if (!recipient) continue;
    const advancePaid = invoice.totals.advancePaid ?? 0;
    const embeddedPayments = invoice.payments.reduce((sum, payment) => {
      if (invoice.paymentMigrationState === "MIGRATED") return sum;
      if (migratedPaymentIds.has(payment._id.toString())) return sum;
      return sum + payment.amount;
    }, 0);
    const paid = advancePaid + invoice.payments.reduce((sum, payment) => sum + payment.amount, 0);
    const balance = Math.max(0, invoice.totals.grandTotal - paid);
    recipient.invoiceCount += 1;
    recipient.invoiced += invoice.totals.grandTotal;
    recipient.advancePaid += advancePaid;
    recipient.embeddedPayments += embeddedPayments;
    recipient.outstanding += balance;
    if (balance === 0) recipient.paidInvoices += 1;
    if (paid > 0) recipient.hasInvoicePayments = true;
    totalInvoicedPaise += invoice.totals.grandTotal;
    outstandingPaise += balance;
  }

  const receivedByRecipient = new Map<string, number>();
  const creditByRecipient = new Map<string, number>();
  let receiptTotalPaise = 0;
  for (const receipt of receipts) {
    const id = receipt.recipientId.toString();
    receivedByRecipient.set(id, (receivedByRecipient.get(id) ?? 0) + receipt.amountReceived);
    creditByRecipient.set(id, (creditByRecipient.get(id) ?? 0) + receipt.unallocatedCredit);
    receiptTotalPaise += receipt.amountReceived;
  }
  const appliedCreditByRecipient = new Map<string, number>();
  for (const application of applications) {
    const id = application.recipientId.toString();
    appliedCreditByRecipient.set(
      id,
      (appliedCreditByRecipient.get(id) ?? 0) + application.amountApplied,
    );
  }

  const resultRecipients = recipients.map((recipient) => {
    const id = recipient._id.toString();
    const totals = recipientTotals.get(id)!;
    const received =
      totals.advancePaid +
      totals.embeddedPayments +
      (receivedByRecipient.get(id) ?? 0);
    const status: PaymentsOverview["recipients"][number]["status"] =
      totals.invoiceCount === 0
        ? "NO_INVOICES"
        : totals.paidInvoices === totals.invoiceCount
          ? "PAID"
          : totals.hasInvoicePayments
            ? "PARTIAL"
            : "UNPAID";
    return {
      recipientId: id,
      recipientName: recipient.name,
      invoiceCount: totals.invoiceCount,
      totalInvoicedRupees: paiseToRupees(totals.invoiced),
      receivedRupees: paiseToRupees(received),
      outstandingRupees: paiseToRupees(totals.outstanding),
      availableCreditRupees: paiseToRupees(
        Math.max(
          0,
          (creditByRecipient.get(id) ?? 0) - (appliedCreditByRecipient.get(id) ?? 0),
        ),
      ),
      status,
    };
  });
  const receivedPaise =
    invoices.reduce((sum, invoice) => sum + (invoice.totals.advancePaid ?? 0), 0) +
    receiptTotalPaise +
    [...recipientTotals.values()].reduce((sum, value) => sum + value.embeddedPayments, 0);

  return {
    totals: {
      totalInvoicedRupees: paiseToRupees(totalInvoicedPaise),
      receivedRupees: paiseToRupees(receivedPaise),
      outstandingRupees: paiseToRupees(outstandingPaise),
    },
    recipients: resultRecipients,
  };
}
