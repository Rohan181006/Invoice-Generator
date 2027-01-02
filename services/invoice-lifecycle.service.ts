import { Types } from "mongoose";
import { dashboardTag, invoicesTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, ValidationError } from "@/lib/errors";
import { formatINR, rupeesToPaise } from "@/lib/gst/money";
import { toInvoiceFormValues } from "@/lib/gst/invoice-mapper";
import { getShipmentRequirementErrors } from "@/lib/invoices/shipment-row";
import { toInvoiceDetail } from "@/lib/invoices/serialize";
import { buildTenantFilter, scopedFindOneAndUpdate, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import {
  InvoiceModel,
  type IInvoice,
  type IInvoicePayment,
  type PaymentStatus,
} from "@/models/invoice.model";
import type { PaymentInput } from "@/schemas/payment";
import { writeAuditLog } from "./audit.service";
import { draftRevisionFilter, getInvoiceDocument } from "./invoice.service";
import { nextInvoiceNumber } from "./invoice-number.service";
import { buildInvoiceReview } from "./invoice-print.service";
import {
  dispatchDrivePdfUploadJob,
  ensureFinalizedInvoicePdfUploadJob,
} from "@/lib/drive/invoice-pdfs";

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
  options?: { revision?: number; reviewKey?: string },
): Promise<ReturnType<typeof toInvoiceDetail>> {
  await connectToDatabase();
  const invoice = await getInvoiceDocument(ctx, id);
  const revision = invoice.revision ?? 0;
  const expectedReviewKey = options?.reviewKey;
  const matchesReview = (current: IInvoice) => !expectedReviewKey || current.finalizationReviewKey === expectedReviewKey;
  const conflict = new ConflictError("The invoice changed. Review it again before finalizing.");
  if (options?.revision !== undefined && options.revision !== revision) throw conflict;
  if (invoice.status === "FINAL") {
    if (!matchesReview(invoice)) throw conflict;
    if (invoice.finalizationAuditPending) invalidateInvoiceLifecycleCaches(ctx.tenantId);
    await deliverFinalizationAudit(invoice);
    const uploadJob = await ensureFinalizedInvoicePdfUploadJob(ctx, id);
    await dispatchDrivePdfUploadJob(uploadJob);
    return toInvoiceDetail(invoice);
  }
  if (invoice.status !== "DRAFT") {
    throw new ValidationError("Only draft invoices can be finalized");
  }
  const shipmentErrors = getShipmentRequirementErrors(toInvoiceFormValues(invoice).shipmentRows);
  if (shipmentErrors.length) throw new ValidationError(shipmentErrors.join(" "));
  if (invoice.particulars.length === 0 || invoice.totals.grandTotal <= 0) {
    throw new ValidationError("Add at least one particular with a positive total before finalizing");
  }

  const { reviewKey, snapshots, profile, model } = await buildInvoiceReview(ctx, invoice);
  if (!(profile.highCourtCity ?? "").trim()) {
    throw new ValidationError("Add High Court city in Company settings before finalizing this invoice.");
  }
  if (expectedReviewKey && expectedReviewKey !== reviewKey) throw conflict;

  const paid = invoice.totals.advancePaid + (invoice.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);
  const manualNumber = invoice.invoiceNumber?.trim();
  let updated: IInvoice | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invoiceNumber = manualNumber || (await nextInvoiceNumber(ctx, invoice.invoiceDate, {
      prefix: profile.invoicePrefix,
      financialYearStartMonth: profile.financialYearStartMonth,
    })).invoiceNumber;
    try {
      updated = await scopedFindOneAndUpdate(
        InvoiceModel,
        ctx,
        { _id: toObjectId(id, "invoiceId"), status: "DRAFT", isDeleted: false, ...draftRevisionFilter(revision) },
        {
          $set: {
            status: "FINAL",
            invoiceNumber,
            finalizedAt: new Date(),
            finalizedBy: toObjectId(ctx.userId, "userId"),
            finalizationReviewKey: reviewKey,
            finalizationAuditPending: true,
            paymentStatus: derivePaymentStatus(invoice.totals.grandTotal, paid),
            "totals.balanceDue": Math.max(0, invoice.totals.grandTotal - paid),
            snapshotVersion: 1,
            termsSnapshot: model.terms,
            accentColorSnapshot: model.accentColor,
            ...snapshots,
          },
        },
      ).lean();
      break;
    } catch (error) {
      if (manualNumber || typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000) {
        throw error;
      }
    }
  }

  if (!updated) {
    const current = await getInvoiceDocument(ctx, id);
    if (current.status !== "FINAL" || (current.revision ?? 0) !== revision || !matchesReview(current)) throw conflict;
    updated = current;
  }

  invalidateInvoiceLifecycleCaches(ctx.tenantId);
  await deliverFinalizationAudit(updated);
  const uploadJob = await ensureFinalizedInvoicePdfUploadJob(ctx, id);
  await dispatchDrivePdfUploadJob(uploadJob);
  return toInvoiceDetail(updated);
}

export async function deliverFinalizationAudit(invoice: Pick<IInvoice, "_id" | "tenantId" | "finalizationAuditPending" | "finalizedBy" | "finalizedAt" | "invoiceNumber">): Promise<void> {
  if (!invoice.finalizationAuditPending || !invoice.finalizedBy) return;
  const id = invoice._id.toString();
  try {
    await writeAuditLog({
      tenantId: invoice.tenantId.toString(), userId: invoice.finalizedBy.toString(),
      action: "FINALIZE_INVOICE", entity: "Invoice", entityId: id, metadata: { invoiceNumber: invoice.invoiceNumber },
    }, { id, timestamp: invoice.finalizedAt });
    await InvoiceModel.updateOne(
      { _id: invoice._id, tenantId: invoice.tenantId },
      { $set: { finalizationAuditPending: false } },
      { timestamps: false },
    );
  } catch {
    console.error("Finalization audit delivery deferred", { invoiceId: id });
  }
}

export async function deliverPaymentAudit(tenantId: string, invoiceId: string, payment: IInvoicePayment): Promise<void> {
  if (!payment.auditPending) return;
  try {
    await writeAuditLog({
      tenantId,
      userId: payment.recordedBy.toString(),
      action: "RECORD_PAYMENT",
      entity: "Invoice",
      entityId: invoiceId,
      metadata: { amount: payment.amount, mode: payment.mode },
    }, { id: payment._id.toString(), timestamp: payment.recordedAt });
    await InvoiceModel.updateOne(
      buildTenantFilter<IInvoice>({ tenantId, userId: payment.recordedBy.toString(), role: "ADMIN" }, {
        _id: toObjectId(invoiceId, "invoiceId"), "payments._id": payment._id,
      }),
      { $set: { "payments.$.auditPending": false } },
      { timestamps: false },
    );
  } catch {
    // The invoice keeps the audit event until a retry or the retention worker delivers it.
    console.error("Payment audit delivery deferred", { invoiceId, paymentId: payment._id.toString() });
  }
}

export async function recordPayment(
  ctx: TenantContext,
  id: string,
  input: PaymentInput,
): Promise<ReturnType<typeof toInvoiceDetail>> {
  await connectToDatabase();
  const amount = rupeesToPaise(input.amountRupees);
  if (amount <= 0 || amount / 100 !== input.amountRupees) {
    throw new ValidationError("Enter a positive payment amount with at most two decimal places");
  }
  const invoiceObjectId = toObjectId(id, "invoiceId");
  const payment: IInvoicePayment = {
    _id: new Types.ObjectId(),
    requestId: input.requestId,
    auditPending: true,
    recordedAt: new Date(),
    amount,
    paidAt: input.paidAt,
    mode: input.mode,
    reference: input.reference ?? "",
    note: input.note ?? "",
    recordedBy: toObjectId(ctx.userId, "userId"),
  };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const invoice: IInvoice = await getInvoiceDocument(ctx, id);
    const prior = input.requestId && invoice.payments.find((item) => item.requestId === input.requestId);
    if (prior) {
      if (prior.amount !== amount || prior.paidAt.getTime() !== payment.paidAt.getTime() ||
          prior.mode !== payment.mode || prior.reference !== payment.reference || prior.note !== payment.note) {
        throw new ConflictError("This payment request was already used for a different payment");
      }
      await deliverPaymentAudit(ctx.tenantId, id, prior);
      return toInvoiceDetail(invoice);
    }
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
        ...(input.requestId ? { "payments.requestId": { $ne: input.requestId } } : {}),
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
      invalidateInvoiceLifecycleCaches(ctx.tenantId);
      await deliverPaymentAudit(ctx.tenantId, id, payment);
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
