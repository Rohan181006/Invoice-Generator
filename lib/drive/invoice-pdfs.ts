import { createHash, randomBytes } from "node:crypto";
import { Types } from "mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { getCachedInvoicePdf } from "@/lib/gridfs/files";
import { connectToDatabase } from "@/lib/db/mongoose";
import type { TenantContext } from "@/lib/tenancy/types";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoiceModel } from "@/models/invoice.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";
import { createDriveApi } from "@/lib/drive/client";
import {
  getDriveOAuthClientForTenant,
  markDriveConnectionRequiresReauth,
} from "@/lib/drive/oauth";

const MAX_UPLOAD_ATTEMPTS = 5;
const UPLOAD_LEASE_MS = 2 * 60 * 1000;

export type DrivePdfUploadResult = {
  state: "UPLOADED" | "ALREADY_UPLOADED" | "RETRY_SCHEDULED" | "REAUTH_REQUIRED" | "FAILED";
  driveFileId?: string;
};

export type DrivePdfRetrySummary = {
  attempted: number;
  uploaded: number;
  retryScheduled: number;
  reconnectRequired: boolean;
};

export type DriveUploadFailureCategory =
  | "AUTH_REVOKED"
  | "PERMISSION_DENIED"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE";

function getProviderStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as {
    status?: unknown;
    code?: unknown;
    response?: { status?: unknown; data?: { error?: unknown } };
  };
  const status = candidate.response?.status ?? candidate.status ?? candidate.code;
  const parsed = typeof status === "number" ? status : Number(status);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function classifyDriveUploadError(error: unknown): DriveUploadFailureCategory {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";
  const responseError =
    error && typeof error === "object"
      ? String((error as { response?: { data?: { error?: unknown } } }).response?.data?.error ?? "")
          .toLowerCase()
      : "";
  const status = getProviderStatus(error);
  if (message.includes("invalid_grant") || responseError.includes("invalid_grant") || status === 401) {
    return "AUTH_REVOKED";
  }
  if (status === 403) return "PERMISSION_DENIED";
  if (status === 429) return "RATE_LIMITED";
  return "PROVIDER_UNAVAILABLE";
}

function safeFailureMessage(category: DriveUploadFailureCategory): string {
  return category;
}

function uploadKey(tenantId: string, invoiceId: string, versionKey: string): string {
  return createHash("sha256")
    .update(`${tenantId}:${invoiceId}:${versionKey}`)
    .digest("hex");
}

function duplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: unknown }).code === 11000,
  );
}

function retryDelayMs(attemptCount: number): number {
  return Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attemptCount - 1));
}

async function getActiveDriveConnection(tenantId: string) {
  const tenant = await TenantModel.findById(tenantId).select("activeDriveConnectionId").lean();
  const connectionId = tenant?.activeDriveConnectionId?.toString();
  if (!connectionId) throw new ConflictError("Google Drive is not connected");

  const connection = await DriveConnectionModel.findOne({
    _id: connectionId,
    tenantId,
    isActive: true,
  })
    .select("folderId authStatus")
    .lean();
  if (!connection) throw new ConflictError("Google Drive connection is unavailable");
  return { connectionId, connection };
}

async function findFinalInvoice(tenantId: string, invoiceId: string): Promise<void> {
  if (!Types.ObjectId.isValid(invoiceId)) throw new ValidationError("Invalid invoice ID");
  const invoice = await InvoiceModel.findOne({
    _id: new Types.ObjectId(invoiceId),
    tenantId,
    status: "FINAL",
    isDeleted: { $ne: true },
  })
    .select("_id")
    .lean();
  if (!invoice) throw new NotFoundError("Invoice not found");
}

function retryScheduled(): DrivePdfUploadResult {
  return { state: "RETRY_SCHEDULED" };
}

async function uploadInvoicePdf(
  input: {
    tenantId: string;
    invoiceId: string;
    versionKey: string;
    filename: string;
    bytes: Buffer;
  },
  forceRetry: boolean,
): Promise<DrivePdfUploadResult> {
  await connectToDatabase();
  await findFinalInvoice(input.tenantId, input.invoiceId);
  const { connectionId, connection } = await getActiveDriveConnection(input.tenantId);
  if (connection.authStatus === "REAUTH_REQUIRED") return { state: "REAUTH_REQUIRED" };
  const oauth = await getDriveOAuthClientForTenant(input.tenantId);
  const drive = createDriveApi(oauth);

  const existing = await InvoicePdfFileModel.findOne({
    tenantId: input.tenantId,
    invoiceId: input.invoiceId,
    versionKey: input.versionKey,
  })
    .select("state driveFileId attemptCount nextAttemptAt")
    .lean();
  if (existing?.state === "UPLOADED" && existing.driveFileId) {
    return { state: "ALREADY_UPLOADED", driveFileId: existing.driveFileId };
  }

  const now = new Date();
  const key = uploadKey(input.tenantId, input.invoiceId, input.versionKey);
  if (existing) {
    try {
      const remote = await drive.files.list({
        q: `appProperties has { key='invoiceStudioUploadKey' and value='${key}' } and trashed = false`,
        pageSize: 10,
        fields: "files(id)",
      }, {
        timeout: 15_000,
      });
      const remoteFileId = remote.data.files?.[0]?.id;
      if (remoteFileId) {
        await InvoicePdfFileModel.findOneAndUpdate(
          {
            tenantId: input.tenantId,
            invoiceId: input.invoiceId,
            versionKey: input.versionKey,
          },
          {
            $set: {
              connectionId,
              filename: input.filename,
              state: "UPLOADED",
              driveFileId: remoteFileId,
              uploadedAt: new Date(),
              lastError: "",
            },
            $unset: { lockToken: "", lockExpiresAt: "", nextAttemptAt: "" },
          },
          { upsert: true, new: true },
        );
        return { state: "UPLOADED", driveFileId: remoteFileId };
      }
    } catch (error) {
      const category = classifyDriveUploadError(error);
      if (category === "AUTH_REVOKED") {
        await markDriveConnectionRequiresReauth(connectionId, input.tenantId).catch(() => undefined);
        return { state: "REAUTH_REQUIRED" };
      }
      if (existing.nextAttemptAt && existing.nextAttemptAt > now) return retryScheduled();
    }
  }
  if (!forceRetry && existing?.nextAttemptAt && existing.nextAttemptAt > now) {
    return retryScheduled();
  }
  if (!forceRetry && (existing?.attemptCount ?? 0) >= MAX_UPLOAD_ATTEMPTS) {
    return { state: "FAILED" };
  }
  if (forceRetry && existing?.state === "FAILED") {
    await InvoicePdfFileModel.updateOne(
      { tenantId: input.tenantId, invoiceId: input.invoiceId, versionKey: input.versionKey },
      { $set: { attemptCount: 0, nextAttemptAt: now } },
    );
  }

  const lockToken = randomBytes(16).toString("hex");
  let row;
  try {
    row = await InvoicePdfFileModel.findOneAndUpdate(
      {
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        versionKey: input.versionKey,
        state: { $ne: "UPLOADED" },
        $and: [
          {
            $or: [{ lockExpiresAt: { $exists: false } }, { lockExpiresAt: { $lte: now } }],
          },
          {
            $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }],
          },
        ],
      },
      {
        $set: {
          connectionId,
          filename: input.filename,
          state: "PENDING",
          lockToken,
          lockExpiresAt: new Date(now.getTime() + UPLOAD_LEASE_MS),
          lastAttemptAt: now,
        },
        $inc: { attemptCount: 1 },
        $unset: { lastError: "" },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
      .select("+lockToken")
      .lean();
  } catch (error) {
    if (duplicateKeyError(error)) return retryScheduled();
    throw error;
  }
  if (!row) return retryScheduled();

  try {
    const found = await drive.files.list({
      q: `appProperties has { key='invoiceStudioUploadKey' and value='${key}' } and trashed = false`,
      pageSize: 10,
      fields: "files(id)",
    }, {
      timeout: 15_000,
    });
    let driveFileId = found.data.files?.[0]?.id ?? "";
    if (!driveFileId) {
      const created = await drive.files.create({
        requestBody: {
          name: input.filename,
          mimeType: "application/pdf",
          parents: [connection.folderId],
          appProperties: {
            invoiceStudioUploadKey: key,
            invoiceStudioTenantId: input.tenantId,
            invoiceStudioInvoiceId: input.invoiceId,
            invoiceStudioVersionKey: input.versionKey,
          },
        },
        media: { mimeType: "application/pdf", body: input.bytes },
        fields: "id",
      }, {
        timeout: 15_000,
      });
      driveFileId = created.data.id ?? "";
    }
    if (!driveFileId) throw new Error("Google Drive did not return a file ID");

    await InvoicePdfFileModel.updateOne(
      { _id: row._id, tenantId: input.tenantId, lockToken },
      {
        $set: {
          state: "UPLOADED",
          driveFileId,
          uploadedAt: new Date(),
          lastError: "",
        },
        $unset: { lockToken: "", lockExpiresAt: "", nextAttemptAt: "" },
      },
    );
    return { state: "UPLOADED", driveFileId };
  } catch (error) {
    const category = classifyDriveUploadError(error);
    if (category === "AUTH_REVOKED") {
      await markDriveConnectionRequiresReauth(connectionId, input.tenantId).catch(() => undefined);
    }
    const attempts = row.attemptCount;
    const canRetry = category !== "AUTH_REVOKED" && category !== "PERMISSION_DENIED" &&
      attempts < MAX_UPLOAD_ATTEMPTS;
    await InvoicePdfFileModel.updateOne(
      { _id: row._id, tenantId: input.tenantId, lockToken },
      {
        $set: {
          state: "FAILED",
          lastError: safeFailureMessage(category),
          ...(canRetry ? { nextAttemptAt: new Date(Date.now() + retryDelayMs(attempts)) } : {}),
        },
        $unset: { lockToken: "", lockExpiresAt: "" },
      },
    ).catch(() => undefined);
    if (category === "AUTH_REVOKED") return { state: "REAUTH_REQUIRED" };
    return canRetry ? retryScheduled() : { state: "FAILED" };
  }
}

export async function uploadInvoicePdfToDrive(input: {
  tenantId: string;
  invoiceId: string;
  versionKey: string;
  filename: string;
  bytes: Buffer;
}): Promise<DrivePdfUploadResult> {
  return uploadInvoicePdf(input, false);
}

export async function retryTenantDrivePdfUploads(
  ctx: TenantContext,
  limit = 10,
): Promise<DrivePdfRetrySummary> {
  await connectToDatabase();
  const now = new Date();
  const pending = await InvoicePdfFileModel.find({
    tenantId: ctx.tenantId,
    $or: [
      {
        state: "FAILED",
        attemptCount: { $lt: MAX_UPLOAD_ATTEMPTS },
        $and: [
          {
            $or: [
              { nextAttemptAt: { $exists: false } },
              { nextAttemptAt: { $lte: now } },
            ],
          },
        ],
      },
      {
        state: "PENDING",
        $or: [
          { lockExpiresAt: { $exists: false } },
          { lockExpiresAt: { $lte: now } },
        ],
      },
    ],
  })
    .sort({ nextAttemptAt: 1, updatedAt: 1 })
    .limit(Math.max(1, Math.min(limit, 25)))
    .select("invoiceId versionKey filename")
    .lean();

  const summary: DrivePdfRetrySummary = {
    attempted: 0,
    uploaded: 0,
    retryScheduled: 0,
    reconnectRequired: false,
  };
  for (const file of pending) {
    const bytes = await getCachedInvoicePdf(ctx, file.invoiceId.toString(), file.versionKey);
    if (!bytes) continue;
    summary.attempted += 1;
    const result = await uploadInvoicePdf(
      {
        tenantId: ctx.tenantId,
        invoiceId: file.invoiceId.toString(),
        versionKey: file.versionKey,
        filename: file.filename,
        bytes,
      },
      true,
    );
    if (result.state === "UPLOADED" || result.state === "ALREADY_UPLOADED") summary.uploaded += 1;
    if (result.state === "RETRY_SCHEDULED") summary.retryScheduled += 1;
    if (result.state === "REAUTH_REQUIRED") summary.reconnectRequired = true;
  }
  return summary;
}
