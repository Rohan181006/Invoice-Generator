import type { FilterQuery } from "mongoose";
import { dashboardTag, invoicesTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { toInvoiceDraft, toInvoiceParticularFormValue } from "@/lib/gst/invoice-mapper";
import { toInvoiceDetail, toInvoiceSummary, type InvoiceDetail, type InvoiceSummary } from "@/lib/invoices/serialize";
import { deleteCachedInvoicePdfs } from "@/lib/gridfs/files";
import { normalizePage, normalizePageSize } from "@/lib/pagination";
import {
  buildTenantFilter,
  scopedCount,
  scopedDeleteOne,
  scopedFind,
  scopedFindById,
  scopedFindOneAndUpdate,
  scopedCreate,
  toObjectId,
} from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import {
  InvoiceModel,
  type IInvoice,
  type InvoiceStatus,
  type PaymentStatus,
} from "@/models/invoice.model";
import { RecipientModel } from "@/models/recipient.model";
import { invoiceDateSchema, type InvoiceFormValues, type InvoiceParticularFormValue } from "@/schemas/invoice";
import { writeAuditLog } from "./audit.service";
import { getCompanyProfile } from "./company.service";

export type InvoiceListParams = {
  search?: string;
  status?: InvoiceStatus;
  paymentStatus?: PaymentStatus;
  recipientId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
};

export type InvoiceListResult = {
  items: InvoiceSummary[];
  total: number;
  page: number;
  pageSize: number;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildInvoiceFilter(
  ctx: TenantContext,
  params: InvoiceListParams,
): FilterQuery<IInvoice> {
  const base: FilterQuery<IInvoice> = { isDeleted: false };

  if (params.status) {
    base.status = params.status;
  }
  if (params.paymentStatus) {
    base.paymentStatus = params.paymentStatus;
  }
  if (params.recipientId) {
    base.recipientId = toObjectId(params.recipientId, "recipientId");
  }
  if (params.from || params.to) {
    if (params.from && !invoiceDateSchema.safeParse(params.from).success) {
      throw new ValidationError("Invalid from date");
    }
    if (params.to && !invoiceDateSchema.safeParse(params.to).success) {
      throw new ValidationError("Invalid to date");
    }
    const invoiceDate: { $gte?: Date; $lte?: Date } = {};
    if (params.from) {
      invoiceDate.$gte = new Date(`${params.from}T00:00:00.000Z`);
    }
    if (params.to) {
      invoiceDate.$lte = new Date(`${params.to}T23:59:59.999Z`);
    }
    base.invoiceDate = invoiceDate;
  }

  const term = params.search?.trim();
  if (!term) {
    return buildTenantFilter<IInvoice>(ctx, base);
  }
  if (/^INV\//i.test(term)) {
    return buildTenantFilter<IInvoice>(ctx, {
      ...base,
      invoiceNumber: new RegExp(`^${escapeRegex(term.toUpperCase())}`),
    });
  }
  const pattern = new RegExp(`^${escapeRegex(term)}`, "i");
  return buildTenantFilter<IInvoice>(ctx, {
    ...base,
    $or: [{ invoiceNumber: pattern }, { recipientName: pattern }],
  });
}

function invalidateInvoiceCaches(tenantId: string): void {
  safeRevalidateTag(dashboardTag(tenantId));
  safeRevalidateTag(invoicesTag(tenantId));
}

async function assertRecipientExists(ctx: TenantContext, recipientId: string, allowArchived = false): Promise<void> {
  const recipient = await scopedFindById(
    RecipientModel,
    ctx,
    toObjectId(recipientId, "recipientId"),
  )
    .select("_id archivedAt")
    .lean();
  if (!recipient || (recipient.archivedAt && !allowArchived)) {
    throw new ValidationError("Recipient not found");
  }
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}

export function draftRevisionFilter(revision: number): FilterQuery<IInvoice> {
  return revision === 0 ? { $or: [{ revision: 0 }, { revision: { $exists: false } }] } : { revision };
}

async function assertInvoiceNumberAvailable(
  ctx: TenantContext,
  invoiceNumber: string,
  excludeInvoiceId?: string,
): Promise<void> {
  const existing = await InvoiceModel.exists({
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
    invoiceNumber,
    ...(excludeInvoiceId ? { _id: { $ne: toObjectId(excludeInvoiceId, "invoiceId") } } : {}),
  });
  if (existing) {
    throw new ValidationError("Invoice number is already in use");
  }
}

export async function createDraft(
  ctx: TenantContext,
  values: InvoiceFormValues,
): Promise<InvoiceDetail> {
  await connectToDatabase();
  const [, profile] = await Promise.all([
    assertRecipientExists(ctx, values.recipientId),
    getCompanyProfile(ctx),
  ]);
  const draft = toInvoiceDraft(values, profile.address.stateCode);

  if (draft.invoiceNumber) {
    await assertInvoiceNumberAvailable(ctx, draft.invoiceNumber);
  }

  let invoice;
  try {
    invoice = await scopedCreate(InvoiceModel, ctx, {
      ...draft,
      status: "DRAFT",
      paymentStatus: "UNPAID",
      createdBy: toObjectId(ctx.userId, "userId"),
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new ValidationError("Invoice number is already in use");
    }
    throw error;
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "CREATE_INVOICE_DRAFT",
    entity: "Invoice",
    entityId: invoice._id.toString(),
  });

  invalidateInvoiceCaches(ctx.tenantId);
  return toInvoiceDetail(invoice);
}

export async function updateDraft(
  ctx: TenantContext,
  id: string,
  values: InvoiceFormValues,
  expectedRevision?: number,
): Promise<InvoiceDetail> {
  await connectToDatabase();
  const [existing, profile] = await Promise.all([
    scopedFindById(InvoiceModel, ctx, toObjectId(id, "invoiceId"))
      .select("status isDeleted recipientId invoiceNumber revision")
      .lean(),
    getCompanyProfile(ctx),
  ]);
  if (!existing || existing.isDeleted) {
    throw new NotFoundError("Invoice not found");
  }
  if (existing.status !== "DRAFT") {
    throw new ValidationError("Only draft invoices can be edited");
  }
  const revision = existing.revision ?? 0;
  if (expectedRevision !== undefined && expectedRevision !== revision) {
    throw new ConflictError("This draft changed in another tab. Reload it before saving.");
  }
  const sameRecipient = existing.recipientId.toString() === values.recipientId;
  await assertRecipientExists(ctx, values.recipientId, sameRecipient);
  const draft = toInvoiceDraft(values, profile.address.stateCode);
  if (!sameRecipient && values.recipientAddressOverride === undefined) draft.recipientAddressOverride = "";

  if (draft.invoiceNumber && draft.invoiceNumber !== existing.invoiceNumber) {
    await assertInvoiceNumberAvailable(ctx, draft.invoiceNumber, id);
  }
  const resetNumber = values.invoiceNumber === "";

  let invoice;
  try {
    invoice = await scopedFindOneAndUpdate(
      InvoiceModel,
      ctx,
      { _id: toObjectId(id, "invoiceId"), status: "DRAFT", isDeleted: false, ...draftRevisionFilter(revision) },
      { $set: draft, $inc: { revision: 1 }, ...(resetNumber ? { $unset: { invoiceNumber: 1 } } : {}) },
    ).lean();
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new ValidationError("Invoice number is already in use");
    }
    throw error;
  }

  if (!invoice) {
    throw new ConflictError("This draft changed in another tab. Reload it before saving.");
  }
  invalidateInvoiceCaches(ctx.tenantId);
  return toInvoiceDetail(invoice);
}

export async function deleteInvoice(ctx: TenantContext, id: string): Promise<void> {
  await connectToDatabase();
  const invoiceObjectId = toObjectId(id, "invoiceId");
  const existing = await scopedFindById(InvoiceModel, ctx, invoiceObjectId)
    .select("status isDeleted")
    .lean();

  if (!existing || existing.isDeleted) {
    throw new NotFoundError("Invoice not found");
  }

  if (existing.status !== "DRAFT") {
    throw new ConflictError("Only drafts can be deleted. Cancel an issued invoice to keep its record.");
  }
  const deleted = await scopedDeleteOne(InvoiceModel, ctx, { _id: invoiceObjectId, status: "DRAFT", isDeleted: false });
  if (deleted.deletedCount === 0) {
    throw new ConflictError("This draft changed. Reload the invoice before deleting it.");
  }

  await Promise.all([
    deleteCachedInvoicePdfs(ctx, id),
    writeAuditLog({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "DELETE_INVOICE",
      entity: "Invoice",
      entityId: id,
    }),
  ]);

  invalidateInvoiceCaches(ctx.tenantId);
}

export async function getInvoice(ctx: TenantContext, id: string): Promise<InvoiceDetail> {
  await connectToDatabase();
  const invoice = await scopedFindById(InvoiceModel, ctx, toObjectId(id, "invoiceId"))
    .lean();
  if (!invoice || invoice.isDeleted) {
    throw new NotFoundError("Invoice not found");
  }
  return toInvoiceDetail(invoice);
}

export async function getInvoiceDocument(ctx: TenantContext, id: string): Promise<IInvoice> {
  await connectToDatabase();
  const invoice = await scopedFindById(InvoiceModel, ctx, toObjectId(id, "invoiceId")).lean();
  if (!invoice || invoice.isDeleted) {
    throw new NotFoundError("Invoice not found");
  }
  return invoice;
}

const INVOICE_SUMMARY_PROJECTION =
  "_id invoiceNumber status paymentStatus recipientName invoiceDate totals.grandTotal totals.balanceDue cancellationReason updatedAt";

export async function listInvoices(
  ctx: TenantContext,
  params: InvoiceListParams,
): Promise<InvoiceListResult> {
  await connectToDatabase();
  const page = normalizePage(params.page);
  const pageSize = normalizePageSize(params.pageSize);
  const filter = buildInvoiceFilter(ctx, params);

  const [documents, total] = await Promise.all([
    scopedFind(InvoiceModel, ctx, filter)
      .select(INVOICE_SUMMARY_PROJECTION)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    scopedCount(InvoiceModel, ctx, filter),
  ]);

  return { items: documents.map(toInvoiceSummary), total, page, pageSize };
}

export async function getPreviousParticulars(
  ctx: TenantContext,
  recipientId: string,
  excludeInvoiceId?: string,
): Promise<{ particulars: InvoiceParticularFormValue[]; placeOfSupplyStateCode?: string }> {
  await connectToDatabase();
  const previous = await scopedFind(
    InvoiceModel,
    ctx,
    {
      recipientId: toObjectId(recipientId, "recipientId"),
      isDeleted: false,
      ...(excludeInvoiceId ? { _id: { $ne: toObjectId(excludeInvoiceId, "excludeInvoiceId") } } : {}),
    },
  )
    .select("particulars placeOfSupplyStateCode")
    .sort({ createdAt: -1 })
    .limit(1)
    .lean();

  const invoice = previous[0];
  if (!invoice) {
    return { particulars: [] };
  }
  return {
    particulars: (invoice.particulars ?? []).map(toInvoiceParticularFormValue),
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
  };
}
