import { ValidationError } from "@/lib/errors";
import { normalizePage, normalizePageSize } from "@/lib/pagination";
import {
  buildTenantFilter,
  scopedCount,
  scopedFind,
  toObjectId,
} from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";
import { AuditLogModel, type IAuditLog } from "@/models/audit-log.model";
import { UserModel } from "@/models/user.model";

export const AUDIT_ACTIONS = [
  "LOGIN",
  "SIGNUP",
  "CREATE_RECIPIENT",
  "UPDATE_RECIPIENT",
  "DELETE_RECIPIENT",
  "CREATE_RECIPIENT_PARTICULAR",
  "UPDATE_RECIPIENT_PARTICULAR",
  "DELETE_RECIPIENT_PARTICULAR",
  "UPDATE_COMPANY_PROFILE",
  "UPLOAD_COMPANY_FILE",
  "DELETE_COMPANY_FILE",
  "CREATE_INVOICE_DRAFT",
  "FINALIZE_INVOICE",
  "RECORD_PAYMENT",
  "APPLY_PAYMENT_CREDIT",
  "MIGRATE_PAYMENT_HISTORY",
  "CANCEL_INVOICE",
] as const;

export type AuditEntry = {
  tenantId: string;
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  metadata?: Record<string, unknown>;
};

export type AuditLogSummary = {
  id: string;
  timestamp: string;
  action: string;
  entity: string;
  entityId: string;
  user: string;
  metadata: Record<string, unknown>;
};

export type AuditLogParams = {
  action?: string;
  entity?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
};

export type AuditLogListResult = {
  items: AuditLogSummary[];
  total: number;
  page: number;
  pageSize: number;
};

const DATE_INPUT_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function writeAuditLog(entry: AuditEntry, event?: { id: string; timestamp?: Date }): Promise<void> {
  const document = {
    tenantId: entry.tenantId,
    userId: entry.userId,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId,
    metadata: entry.metadata ?? {},
  };
  if (!event) {
    await AuditLogModel.create(document);
    return;
  }

  const filter = { _id: toObjectId(event.id), tenantId: toObjectId(entry.tenantId, "tenantId") };
  try {
    await AuditLogModel.findOneAndUpdate(
      filter,
      { $setOnInsert: { ...document, timestamp: event.timestamp ?? new Date() } },
      { upsert: true },
    );
  } catch (error) {
    if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000 ||
        !(await AuditLogModel.exists(filter))) {
      throw error;
    }
  }
}

export async function listAuditLogs(
  ctx: TenantContext,
  params: AuditLogParams,
): Promise<AuditLogListResult> {
  const filter = buildTenantFilter<IAuditLog>(ctx);
  if (params.action) {
    filter.action = params.action;
  }
  if (params.entity) {
    filter.entity = params.entity;
  }
  if (params.from || params.to) {
    if (params.from && !DATE_INPUT_REGEX.test(params.from)) {
      throw new ValidationError("Invalid from date");
    }
    if (params.to && !DATE_INPUT_REGEX.test(params.to)) {
      throw new ValidationError("Invalid to date");
    }
    const timestamp: { $gte?: Date; $lte?: Date } = {};
    if (params.from) {
      timestamp.$gte = new Date(`${params.from}T00:00:00.000Z`);
    }
    if (params.to) {
      timestamp.$lte = new Date(`${params.to}T23:59:59.999Z`);
    }
    filter.timestamp = timestamp;
  }

  const page = normalizePage(params.page);
  const pageSize = normalizePageSize(params.pageSize);

  const [documents, total] = await Promise.all([
    scopedFind(AuditLogModel, ctx, filter)
      .sort({ timestamp: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    scopedCount(AuditLogModel, ctx, filter),
  ]);

  const userIds = Array.from(
    new Set(documents.map((document) => document.userId.toString())),
  );
  const users = await UserModel.find({
    _id: { $in: userIds.map((id) => toObjectId(id, "userId")) },
    tenantId: toObjectId(ctx.tenantId, "tenantId"),
  })
    .select("name email")
    .lean();

  const userLabels = new Map(
    users.map((user) => [user._id.toString(), `${user.name} (${user.email})`]),
  );

  return {
    items: documents.map((document) => ({
      id: document._id.toString(),
      timestamp: new Date(document.timestamp).toISOString(),
      action: document.action,
      entity: document.entity,
      entityId: document.entityId,
      user: userLabels.get(document.userId.toString()) ?? document.userId.toString(),
      metadata: (document.metadata ?? {}) as Record<string, unknown>,
    })),
    total,
    page,
    pageSize,
  };
}
