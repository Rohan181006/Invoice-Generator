import { dashboardTag, invoicesTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import { formatINR, rupeesToPaise } from "@/lib/gst/money";
import { toInvoiceDetail } from "@/lib/invoices/serialize";
import { scopedFindOneAndUpdate, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import {
  InvoiceModel,
  type IInvoice,
  type PaymentStatus,
} from "@/models/invoice.model";
import type { PaymentInput } from "@/schemas/payment";
import { writeAuditLog } from "./audit.service";
import { getCompanyProfile } from "./company.service";
import { getInvoiceDocument } from "./invoice.service";
import { nextInvoiceNumber } from "./invoice-number.service";
import { buildInvoiceSnapshots } from "./invoice-print.service";

export function derivePaymentStatus(grandTotal: number, paid: number): PaymentStatus {
  if (paid <= 0) {
    return "UNPAID";
  }
  return paid >= grandTotal ? "PAID" : "PARTIAL";
}

function invalidateInvoiceLifecycleCaches(tenantId: string): void {
  safeRevalidateTag(dashboardTag(tenantId));
  safeRevalidateTag(invoicesTag(tenantId));
}

export async function finalizeInvoice(
  ctx: TenantContext,
  id: string,
): Promise<ReturnType<typeof toInvoiceDetail>> {
  await connectToDatabase();
  const invoice = await getInvoiceDocument(ctx, id);
  if (invoice.status !== "DRAFT") {
    throw new ValidationError("Only draft invoices can be finalized");
  }
  if (invoice.particulars.length === 0 || invoice.totals.grandTotal <= 0) {
    throw new ValidationError("Add at least one particular with a positive total before finalizing");
  }

  const profile = await getCompanyProfile(ctx);
  const snapshots = await buildInvoiceSnapshots(ctx, invoice, profile);
  const invoiceNumber =
    invoice.invoiceNumber?.trim() ||
    (
      await nextInvoiceNumber(ctx, invoice.invoiceDate, {
        prefix: profile.invoicePrefix,
        financialYearStartMonth: profile.financialYearStartMonth,
      })
    ).invoiceNumber;

  const updated = await scopedFindOneAndUpdate(
    InvoiceModel,
    ctx,
    { _id: toObjectId(id, "invoiceId"), status: "DRAFT" },
    {
      $set: {
        status: "FINAL",
        invoiceNumber,
        finalizedAt: new Date(),
        ...snapshots,
      },
    },
  ).lean();

  if (!updated) {
    throw new ValidationError("Invoice is no longer a draft");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "FINALIZE_INVOICE",
    entity: "Invoice",
    entityId: id,
    metadata: { invoiceNumber },
  });

  invalidateInvoiceLifecycleCaches(ctx.tenantId);
  return toInvoiceDetail(updated);
}

export async function recordPayment(
  ctx: TenantContext,
  id: string,
  input: PaymentInput,
): Promise<ReturnType<typeof toInvoiceDetail>> {
  await connectToDatabase();
  const amount = rupeesToPaise(input.amountRupees);
  const invoiceObjectId = toObjectId(id, "invoiceId");
  const payment = {
    amount,
    paidAt: input.paidAt,
    mode: input.mode,
    reference: input.reference ?? "",
    note: input.note ?? "",
    recordedBy: toObjectId(ctx.userId, "userId"),
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invoice: IInvoice = await getInvoiceDocument(ctx, id);
    if (invoice.status === "CANCELLED") {
      throw new ValidationError("Cancelled invoices cannot receive payments");
    }
    if (invoice.status !== "FINAL") {
      throw new ValidationError("Only finalized invoices can receive payments");
    }

    const paidBefore =
      invoice.totals.advancePaid +
      invoice.payments.reduce((total, existingPayment) => total + existingPayment.amount, 0);
    const balanceBefore = Math.max(0, invoice.totals.grandTotal - paidBefore);
    if (amount > balanceBefore) {
      throw new ValidationError(`Payment exceeds the balance due of ${formatINR(balanceBefore)}`);
    }

    const paidAfter = paidBefore + amount;
    // Optimistic CAS ensures concurrent payment requests cannot both spend the same remaining balance.
    const updated = await scopedFindOneAndUpdate(
      InvoiceModel,
      ctx,
      {
        _id: invoiceObjectId,
        status: "FINAL",
        "totals.balanceDue": invoice.totals.balanceDue,
        $expr: { $eq: [{ $size: "$payments" }, invoice.payments.length] },
      },
      {
        $push: { payments: payment },
        $set: {
          "totals.balanceDue": Math.max(0, invoice.totals.grandTotal - paidAfter),
          paymentStatus: derivePaymentStatus(invoice.totals.grandTotal, paidAfter),
        },
      },
    ).lean();

    if (updated) {
      await writeAuditLog({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "RECORD_PAYMENT",
        entity: "Invoice",
        entityId: id,
        metadata: { amount, mode: input.mode },
      });

      invalidateInvoiceLifecycleCaches(ctx.tenantId);
      return toInvoiceDetail(updated);
    }
  }

  throw new ValidationError("Invoice payment could not be recorded due to a concurrent update; please retry");
}

export async function cancelInvoice(
  ctx: TenantContext,
  id: string,
  reason: string,
): Promise<ReturnType<typeof toInvoiceDetail>> {
  await connectToDatabase();
  const trimmed = reason.trim();
  if (!trimmed) {
    throw new ValidationError("Cancellation reason is required");
  }
  const invoice = await getInvoiceDocument(ctx, id);
  if (invoice.status !== "FINAL") {
    throw new ValidationError("Only finalized invoices can be cancelled");
  }

  const updated = await scopedFindOneAndUpdate(
    InvoiceModel,
    ctx,
    { _id: toObjectId(id, "invoiceId"), status: "FINAL" },
    {
      $set: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancellationReason: trimmed,
      },
    },
  ).lean();

  if (!updated) {
    throw new ValidationError("Invoice is no longer finalized");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "CANCEL_INVOICE",
    entity: "Invoice",
    entityId: id,
    metadata: { reason: trimmed },
  });

  invalidateInvoiceLifecycleCaches(ctx.tenantId);
  return toInvoiceDetail(updated);
}
