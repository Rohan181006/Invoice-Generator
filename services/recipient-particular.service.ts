import type { FilterQuery } from "mongoose";
import { cachedQuery } from "@/lib/cache/server-cache";
import { particularsTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { toParticularSummary, type ParticularSummary } from "@/lib/recipients/serialize";
import {
  buildTenantFilter,
  scopedCreate,
  scopedDeleteOne,
  scopedFind,
  scopedFindById,
  scopedFindOneAndUpdate,
  scopedUpdateMany,
  toObjectId,
} from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { RecipientModel } from "@/models/recipient.model";
import {
  RecipientParticularModel,
  type IRecipientParticular,
} from "@/models/recipient-particular.model";
import type { RecipientParticularInput } from "@/schemas/recipient-particular";
import { writeAuditLog } from "./audit.service";

export function buildParticularFilter(
  ctx: TenantContext,
  recipientId: string,
  extra: FilterQuery<IRecipientParticular> = {},
): FilterQuery<IRecipientParticular> {
  return buildTenantFilter<IRecipientParticular>(ctx, {
    ...extra,
    recipientId: toObjectId(recipientId, "recipientId"),
  });
}

async function assertRecipientExists(ctx: TenantContext, recipientId: string): Promise<void> {
  const recipient = await scopedFindById(
    RecipientModel,
    ctx,
    toObjectId(recipientId, "recipientId"),
  )
    .select("_id")
    .lean();
  if (!recipient) {
    throw new NotFoundError("Recipient not found");
  }
}

function assertMatchingRecipient(recipientId: string, input: RecipientParticularInput): void {
  if (input.recipientId !== recipientId) {
    throw new ValidationError("Particular recipient does not match the URL");
  }
}

const PARTICULAR_PROJECTION =
  "_id recipientId description sacCode defaultTaxType defaultAmount defaultCgstRate defaultSgstRate defaultIgstRate usageCount lastUsedAt";

export async function listParticulars(
  ctx: TenantContext,
  recipientId: string,
  search?: string,
): Promise<ParticularSummary[]> {
  const term = search?.trim();
  if (!term) {
    return cachedQuery(
      ["recipient-particulars", ctx.tenantId, recipientId],
      [particularsTag(ctx.tenantId, recipientId)],
      60,
      async () => {
        await connectToDatabase();
        await assertRecipientExists(ctx, recipientId);
        const documents = await scopedFind(
          RecipientParticularModel,
          ctx,
          buildParticularFilter(ctx, recipientId),
        )
          .select(PARTICULAR_PROJECTION)
          .sort({ lastUsedAt: -1, createdAt: 1, _id: 1 })
          .lean();
        return documents.map(toParticularSummary);
      },
    );
  }

  await connectToDatabase();
  await assertRecipientExists(ctx, recipientId);
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}`, "i");
  const filter = buildParticularFilter(ctx, recipientId, {
    $or: [{ description: pattern }, { sacCode: pattern }],
  });

  const documents = await scopedFind(RecipientParticularModel, ctx, filter)
    .select(PARTICULAR_PROJECTION)
    .sort({ lastUsedAt: -1, createdAt: 1, _id: 1 })
    .lean();
  return documents.map(toParticularSummary);
}

export async function findParticularsByIds(
  ctx: TenantContext,
  recipientId: string,
  ids: string[],
): Promise<ParticularSummary[]> {
  await connectToDatabase();
  const objectIds = ids.map((id) => toObjectId(id, "particularId"));
  const documents = await scopedFind(
    RecipientParticularModel,
    ctx,
    buildParticularFilter(ctx, recipientId, { _id: { $in: objectIds } }),
  )
    .select(PARTICULAR_PROJECTION)
    .lean();
  return documents.map(toParticularSummary);
}

export async function createParticular(
  ctx: TenantContext,
  recipientId: string,
  input: RecipientParticularInput,
): Promise<ParticularSummary> {
  await connectToDatabase();
  assertMatchingRecipient(recipientId, input);
  await assertRecipientExists(ctx, recipientId);

  const particular = await scopedCreate(RecipientParticularModel, ctx, input);
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "CREATE_RECIPIENT_PARTICULAR",
    entity: "RecipientParticular",
    entityId: particular._id.toString(),
    metadata: { recipientId },
  });
  safeRevalidateTag(particularsTag(ctx.tenantId, recipientId));
  return toParticularSummary(particular);
}

export async function updateParticular(
  ctx: TenantContext,
  recipientId: string,
  particularId: string,
  input: RecipientParticularInput,
): Promise<ParticularSummary> {
  await connectToDatabase();
  assertMatchingRecipient(recipientId, input);
  await assertRecipientExists(ctx, recipientId);

  const particular = await scopedFindOneAndUpdate(
    RecipientParticularModel,
    ctx,
    buildParticularFilter(ctx, recipientId, {
      _id: toObjectId(particularId, "particularId"),
    }),
    { $set: input },
  ).lean();

  if (!particular) {
    throw new NotFoundError("Saved particular not found");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "UPDATE_RECIPIENT_PARTICULAR",
    entity: "RecipientParticular",
    entityId: particularId,
    metadata: { recipientId },
  });
  safeRevalidateTag(particularsTag(ctx.tenantId, recipientId));
  return toParticularSummary(particular);
}

export async function deleteParticular(
  ctx: TenantContext,
  recipientId: string,
  particularId: string,
): Promise<void> {
  await connectToDatabase();
  await assertRecipientExists(ctx, recipientId);
  const result = await scopedDeleteOne(
    RecipientParticularModel,
    ctx,
    buildParticularFilter(ctx, recipientId, {
      _id: toObjectId(particularId, "particularId"),
    }),
  );
  if (result.deletedCount === 0) {
    throw new NotFoundError("Saved particular not found");
  }

  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "DELETE_RECIPIENT_PARTICULAR",
    entity: "RecipientParticular",
    entityId: particularId,
    metadata: { recipientId },
  });
  safeRevalidateTag(particularsTag(ctx.tenantId, recipientId));
}

export async function recordParticularUsage(
  ctx: TenantContext,
  recipientId: string,
  ids: string[],
): Promise<number> {
  await connectToDatabase();
  await assertRecipientExists(ctx, recipientId);
  const objectIds = ids.map((id) => toObjectId(id, "particularId"));
  if (objectIds.length === 0) {
    return 0;
  }

  const result = await scopedUpdateMany(
    RecipientParticularModel,
    ctx,
    buildParticularFilter(ctx, recipientId, { _id: { $in: objectIds } }),
    { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } },
  );
  safeRevalidateTag(particularsTag(ctx.tenantId, recipientId));
  return result.modifiedCount;
}
