import {
  Types,
  type AnyKeys,
  type AnyObject,
  type FilterQuery,
  type Model,
  type PipelineStage,
  type UpdateQuery,
} from "mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { TenantContext } from "./types";

export function toObjectId(value: string | Types.ObjectId, field = "id"): Types.ObjectId {
  if (value instanceof Types.ObjectId) {
    return value;
  }
  if (!Types.ObjectId.isValid(value)) {
    throw new ValidationError(`Invalid ${field}`);
  }
  return new Types.ObjectId(value);
}

export function buildTenantFilter<T>(
  ctx: TenantContext,
  filter: FilterQuery<T> = {},
): FilterQuery<T> {
  return {
    ...filter,
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
  } as FilterQuery<T>;
}

export function scopedFind<T>(model: Model<T>, ctx: TenantContext, filter: FilterQuery<T> = {}) {
  return model.find(buildTenantFilter(ctx, filter));
}

export function scopedFindOne<T>(model: Model<T>, ctx: TenantContext, filter: FilterQuery<T>) {
  return model.findOne(buildTenantFilter(ctx, filter));
}

export function scopedFindById<T>(model: Model<T>, ctx: TenantContext, id: string | Types.ObjectId) {
  return scopedFindOne(model, ctx, { _id: toObjectId(id) } as FilterQuery<T>);
}

export function scopedCount<T>(model: Model<T>, ctx: TenantContext, filter: FilterQuery<T> = {}) {
  return model.countDocuments(buildTenantFilter(ctx, filter));
}

export function scopedUpdateOne<T>(
  model: Model<T>,
  ctx: TenantContext,
  filter: FilterQuery<T>,
  update: UpdateQuery<T>,
) {
  return model.updateOne(buildTenantFilter(ctx, filter), update);
}

export function scopedUpdateById<T>(
  model: Model<T>,
  ctx: TenantContext,
  id: string | Types.ObjectId,
  update: UpdateQuery<T>,
) {
  return scopedUpdateOne(model, ctx, { _id: toObjectId(id) } as FilterQuery<T>, update);
}

export function scopedFindOneAndUpdate<T>(
  model: Model<T>,
  ctx: TenantContext,
  filter: FilterQuery<T>,
  update: UpdateQuery<T>,
) {
  return model.findOneAndUpdate(buildTenantFilter(ctx, filter), update, {
    new: true,
    runValidators: true,
  });
}

export function scopedUpdateMany<T>(
  model: Model<T>,
  ctx: TenantContext,
  filter: FilterQuery<T>,
  update: UpdateQuery<T>,
) {
  return model.updateMany(buildTenantFilter(ctx, filter), update);
}

export function scopedDeleteOne<T>(model: Model<T>, ctx: TenantContext, filter: FilterQuery<T>) {
  return model.deleteOne(buildTenantFilter(ctx, filter));
}

export function scopedDeleteMany<T>(model: Model<T>, ctx: TenantContext, filter: FilterQuery<T>) {
  return model.deleteMany(buildTenantFilter(ctx, filter));
}

export function scopedAggregate<T, TResult>(
  model: Model<T>,
  ctx: TenantContext,
  pipeline: PipelineStage[],
) {
  return model.aggregate<TResult>([
    { $match: { tenantId: toObjectId(ctx.tenantId, "tenantId") } },
    ...pipeline,
  ]);
}

export async function scopedCreate<T>(
  model: Model<T>,
  ctx: TenantContext,
  data: AnyKeys<T> & AnyObject,
) {
  return model.create({ ...data, tenantId: toObjectId(ctx.tenantId, "tenantId") });
}

export function assertTenantOwned<T extends { tenantId: Types.ObjectId | string }>(
  doc: T | null | undefined,
  ctx: TenantContext,
): T {
  if (!doc || String(doc.tenantId) !== ctx.tenantId) {
    throw new NotFoundError();
  }
  return doc;
}

export function assertFileTenant(
  metadata: { tenantId?: string } | null | undefined,
  ctx: TenantContext,
): void {
  if (!metadata?.tenantId || metadata.tenantId !== ctx.tenantId) {
    throw new NotFoundError("File not found");
  }
}
