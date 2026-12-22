import { cache } from "react";
import type { FilterQuery } from "mongoose";
import { cachedQuery } from "@/lib/cache/server-cache";
import { dashboardTag, particularsTag, recipientsTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { toRecipientDetail, toRecipientSummary, type RecipientDetail, type RecipientSummary } from "@/lib/recipients/serialize";
import { NotFoundError } from "@/lib/errors";
import { normalizePage, normalizePageSize } from "@/lib/pagination";
import {
  buildTenantFilter,
  scopedCount,
  scopedCreate,
  scopedFind,
  scopedFindById,
  scopedFindOneAndUpdate,
  toObjectId,
} from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { RecipientModel, type IRecipient } from "@/models/recipient.model";
import type { RecipientInput } from "@/schemas/recipient";
import { writeAuditLog } from "./audit.service";

export type RecipientListParams = {
  search?: string;
  page?: number;
  pageSize?: number;
};

export type RecipientListResult = {
  items: RecipientSummary[];
  total: number;
  page: number;
  pageSize: number;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildRecipientFilter(ctx: TenantContext, search?: string): FilterQuery<IRecipient> {
  const term = search?.trim();
  if (!term) {
    return buildTenantFilter<IRecipient>(ctx, { archivedAt: { $exists: false } });
  }
  const pattern = new RegExp(`^${escapeRegex(term)}`, "i");
  return buildTenantFilter<IRecipient>(ctx, {
    archivedAt: { $exists: false },
    $or: [{ name: pattern }, { gstin: pattern }, { email: pattern }],
  });
}

function invalidateRecipientCaches(tenantId: string, recipientId?: string): void {
  safeRevalidateTag(recipientsTag(tenantId));
  safeRevalidateTag(dashboardTag(tenantId));
  if (recipientId) {
    safeRevalidateTag(particularsTag(tenantId, recipientId));
  }
}

const RECIPIENT_SUMMARY_PROJECTION =
  "_id name shortForm gstin email phone address.city address.state address.stateCode createdAt";

export async function listRecipients(
  ctx: TenantContext,
  params: RecipientListParams,
): Promise<RecipientListResult> {
  await connectToDatabase();
  const page = normalizePage(params.page);
  const pageSize = normalizePageSize(params.pageSize);
  const filter = buildRecipientFilter(ctx, params.search);

  const [documents, total] = await Promise.all([
    scopedFind(RecipientModel, ctx, filter)
      .select(RECIPIENT_SUMMARY_PROJECTION)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    scopedCount(RecipientModel, ctx, filter),
  ]);

  return { items: documents.map(toRecipientSummary), total, page, pageSize };
}

export const listRecipientOptions = cache(
  async (ctx: TenantContext): Promise<RecipientDetail[]> =>
    cachedQuery(
      ["recipient-options", ctx.tenantId],
      [recipientsTag(ctx.tenantId)],
      60,
      () => searchRecipientOptions(ctx, { pageSize: 100 }),
    ),
);

export async function searchRecipientOptions(ctx: TenantContext, params: RecipientListParams): Promise<RecipientDetail[]> {
  await connectToDatabase();
  const pageSize = normalizePageSize(params.pageSize);
  const documents = await scopedFind(RecipientModel, ctx, buildRecipientFilter(ctx, params.search))
    .select("_id name shortForm gstin email phone address")
    .sort({ createdAt: -1, _id: -1 })
    .skip((normalizePage(params.page) - 1) * pageSize)
    .limit(pageSize)
    .lean();
  return documents.map(toRecipientDetail);
}

export async function getRecipient(ctx: TenantContext, id: string): Promise<RecipientDetail> {
  await connectToDatabase();
  const recipient = await scopedFindById(RecipientModel, ctx, toObjectId(id, "recipientId")).lean();
  if (!recipient) {
    throw new NotFoundError("Recipient not found");
  }
  return toRecipientDetail(recipient);
}

export async function createRecipient(
  ctx: TenantContext,
  input: RecipientInput,
): Promise<RecipientDetail> {
  await connectToDatabase();
  const recipient = await scopedCreate(RecipientModel, ctx, input);
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "CREATE_RECIPIENT",
    entity: "Recipient",
    entityId: recipient._id.toString(),
  });
  invalidateRecipientCaches(ctx.tenantId);
  return toRecipientDetail(recipient);
}

export async function updateRecipient(
  ctx: TenantContext,
  id: string,
  input: RecipientInput,
): Promise<RecipientDetail> {
  await connectToDatabase();
  const recipient = await scopedFindOneAndUpdate(
    RecipientModel,
    ctx,
    { _id: toObjectId(id, "recipientId"), archivedAt: { $exists: false } },
    { $set: input },
  ).lean();

  if (!recipient) {
    throw new NotFoundError("Recipient not found");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "UPDATE_RECIPIENT",
    entity: "Recipient",
    entityId: id,
  });
  invalidateRecipientCaches(ctx.tenantId);
  return toRecipientDetail(recipient);
}

export async function deleteRecipient(ctx: TenantContext, id: string): Promise<void> {
  await connectToDatabase();
  const recipientId = toObjectId(id, "recipientId");
  const archived = await scopedFindOneAndUpdate(RecipientModel, ctx,
    { _id: recipientId, archivedAt: { $exists: false } }, { $set: { archivedAt: new Date() } },
  );
  if (!archived) {
    throw new NotFoundError("Recipient not found");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "DELETE_RECIPIENT",
    entity: "Recipient",
    entityId: id,
  });
  invalidateRecipientCaches(ctx.tenantId, id);
}
