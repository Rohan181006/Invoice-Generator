import type { FilterQuery } from "mongoose";
import { cachedQuery } from "@/lib/cache/server-cache";
import { dashboardTag, particularsTag, safeRevalidateTag } from "@/lib/cache/tags";
import { connectToDatabase } from "@/lib/db/mongoose";
import { NotFoundError } from "@/lib/errors";
import {
  toWorkspaceParticularSummary,
  type WorkspaceParticularSummary,
} from "@/lib/recipients/serialize";
import {
  buildTenantFilter,
  scopedCreate,
  scopedDeleteOne,
  scopedFind,
  scopedFindOneAndUpdate,
  scopedUpdateMany,
  toObjectId,
} from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import {
  WorkspaceParticularModel,
  type IWorkspaceParticular,
} from "@/models/particular.model";
import type { WorkspaceParticularInput } from "@/schemas/particular";
import { writeAuditLog } from "./audit.service";

const PARTICULAR_PROJECTION =
  "_id description sacCode defaultTaxType defaultCgstRate defaultSgstRate defaultIgstRate usageCount lastUsedAt";

export function buildWorkspaceParticularFilter(
  ctx: TenantContext,
  extra: FilterQuery<IWorkspaceParticular> = {},
): FilterQuery<IWorkspaceParticular> {
  return buildTenantFilter<IWorkspaceParticular>(ctx, extra);
}

function invalidateParticularCaches(tenantId: string): void {
  safeRevalidateTag(particularsTag(tenantId));
  safeRevalidateTag(dashboardTag(tenantId));
}

export async function listWorkspaceParticulars(
  ctx: TenantContext,
  search?: string,
): Promise<WorkspaceParticularSummary[]> {
  const term = search?.trim();
  if (!term) {
    return cachedQuery(
      ["workspace-particulars", ctx.tenantId],
      [particularsTag(ctx.tenantId)],
      60,
      async () => {
        await connectToDatabase();
        const documents = await scopedFind(
          WorkspaceParticularModel,
          ctx,
          buildWorkspaceParticularFilter(ctx),
        )
          .select(PARTICULAR_PROJECTION)
          .sort({ lastUsedAt: -1, createdAt: 1, _id: 1 })
          .lean();
        return documents.map(toWorkspaceParticularSummary);
      },
    );
  }

  await connectToDatabase();
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}`, "i");
  const documents = await scopedFind(
    WorkspaceParticularModel,
    ctx,
    buildWorkspaceParticularFilter(ctx, {
      $or: [{ description: pattern }, { sacCode: pattern }],
    }),
  )
    .select(PARTICULAR_PROJECTION)
    .sort({ lastUsedAt: -1, createdAt: 1, _id: 1 })
    .lean();
  return documents.map(toWorkspaceParticularSummary);
}

export async function createWorkspaceParticular(
  ctx: TenantContext,
  input: WorkspaceParticularInput,
): Promise<WorkspaceParticularSummary> {
  await connectToDatabase();
  const particular = await scopedCreate(WorkspaceParticularModel, ctx, input);
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "CREATE_PARTICULAR",
    entity: "Particular",
    entityId: particular._id.toString(),
  });
  invalidateParticularCaches(ctx.tenantId);
  return toWorkspaceParticularSummary(particular);
}

export async function updateWorkspaceParticular(
  ctx: TenantContext,
  particularId: string,
  input: WorkspaceParticularInput,
): Promise<WorkspaceParticularSummary> {
  await connectToDatabase();
  const particular = await scopedFindOneAndUpdate(
    WorkspaceParticularModel,
    ctx,
    buildWorkspaceParticularFilter(ctx, {
      _id: toObjectId(particularId, "particularId"),
    }),
    { $set: input },
  ).lean();
  if (!particular) {
    throw new NotFoundError("Shared particular not found");
  }
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "UPDATE_PARTICULAR",
    entity: "Particular",
    entityId: particularId,
  });
  invalidateParticularCaches(ctx.tenantId);
  return toWorkspaceParticularSummary(particular);
}

export async function deleteWorkspaceParticular(
  ctx: TenantContext,
  particularId: string,
): Promise<void> {
  await connectToDatabase();
  const result = await scopedDeleteOne(
    WorkspaceParticularModel,
    ctx,
    buildWorkspaceParticularFilter(ctx, {
      _id: toObjectId(particularId, "particularId"),
    }),
  );
  if (result.deletedCount === 0) {
    throw new NotFoundError("Shared particular not found");
  }
  await writeAuditLog({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "DELETE_PARTICULAR",
    entity: "Particular",
    entityId: particularId,
  });
  invalidateParticularCaches(ctx.tenantId);
}

export async function recordWorkspaceParticularUsage(
  ctx: TenantContext,
  ids: string[],
): Promise<number> {
  await connectToDatabase();
  const objectIds = ids.map((id) => toObjectId(id, "particularId"));
  if (objectIds.length === 0) {
    return 0;
  }
  const result = await scopedUpdateMany(
    WorkspaceParticularModel,
    ctx,
    buildWorkspaceParticularFilter(ctx, { _id: { $in: objectIds } }),
    { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } },
  );
  safeRevalidateTag(particularsTag(ctx.tenantId));
  return result.modifiedCount;
}
