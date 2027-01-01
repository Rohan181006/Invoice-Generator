import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { Types } from "mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { connectToDatabase } from "@/lib/db/mongoose";
import type { TenantContext } from "@/lib/tenancy/types";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoiceModel } from "@/models/invoice.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";
import { createDriveApi } from "@/lib/drive/client";
import { getDriveWorkerOrigin } from "@/lib/drive/worker-auth";
import {
  getDriveOAuthClientForTenant,
  markDriveConnectionRequiresReauth,
} from "@/lib/drive/oauth";

const MAX_UPLOAD_ATTEMPTS = 5;
const UPLOAD_LEASE_MS = 2 * 60 * 1000;
const PDF_RENDER_VERSION = "pdf-v3";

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

export type ClaimedDrivePdfUploadJob = {
  jobId: string;
  tenantId: string;
  invoiceId: string;
  versionKey: string;
  filename: string;
  lockToken: string;
  finalizedBy: string;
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

export function invoicePdfVersionKey(status: string, updatedAt: Date | number): string {
  return `${PDF_RENDER_VERSION}-${status}-${new Date(updatedAt).getTime()}`;
}

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, "_") || "invoice";
}

export async function ensureFinalizedInvoicePdfUploadJob(
  ctx: TenantContext,
  invoiceId: string,
): Promise<{ jobId: string; tenantId: string; invoiceId: string; versionKey: string }> {
  await connectToDatabase();
  if (!Types.ObjectId.isValid(invoiceId)) throw new ValidationError("Invalid invoice ID");
  const invoice = await InvoiceModel.findOne({
    _id: new Types.ObjectId(invoiceId),
    tenantId: ctx.tenantId,
    status: "FINAL",
    isDeleted: { $ne: true },
  })
    .select("invoiceNumber updatedAt")
    .lean();
  if (!invoice) throw new NotFoundError("Invoice not found");

  const versionKey = invoicePdfVersionKey("FINAL", invoice.updatedAt ?? invoice._id.getTimestamp());
  const tenant = await TenantModel.findById(ctx.tenantId).select("activeDriveConnectionId").lean();
  const activeConnectionId = tenant?.activeDriveConnectionId?.toString();
  const connection = activeConnectionId
    ? await DriveConnectionModel.findOne({
        _id: activeConnectionId,
        tenantId: ctx.tenantId,
        isActive: true,
      })
        .select("authStatus")
        .lean()
    : null;
  const canUpload = Boolean(connection && connection.authStatus !== "REAUTH_REQUIRED");
  const identity = {
    tenantId: new Types.ObjectId(ctx.tenantId),
    invoiceId: new Types.ObjectId(invoiceId),
    versionKey,
  };
  const existing = await InvoicePdfFileModel.findOne(identity).select("_id state").lean();
  if (existing) {
    if (existing.state !== "UPLOADED") {
      await InvoicePdfFileModel.updateOne(
        { _id: existing._id, tenantId: ctx.tenantId, state: { $ne: "UPLOADED" } },
        {
          $set: {
            state: canUpload ? "PENDING" : "PAUSED",
            ...(canUpload ? { connectionId: activeConnectionId } : {}),
            filename: `${safeFilename(invoice.invoiceNumber || invoiceId)}.pdf`,
            lastError: "",
          },
          ...(!canUpload ? { $unset: { connectionId: "", nextAttemptAt: "" } } : {}),
        },
      );
    }
    return { jobId: existing._id.toString(), tenantId: ctx.tenantId, invoiceId, versionKey };
  }

  try {
    const job = await InvoicePdfFileModel.create({
      ...identity,
      ...(canUpload ? { connectionId: new Types.ObjectId(activeConnectionId) } : {}),
      filename: `${safeFilename(invoice.invoiceNumber || invoiceId)}.pdf`,
      state: canUpload ? "PENDING" : "PAUSED",
      attemptCount: 0,
      lastError: "",
    });
    return { jobId: job._id.toString(), tenantId: ctx.tenantId, invoiceId, versionKey };
  } catch (error) {
    if (!duplicateKeyError(error)) throw error;
    const job = await InvoicePdfFileModel.findOne(identity).select("_id").lean();
    if (!job) throw error;
    return { jobId: job._id.toString(), tenantId: ctx.tenantId, invoiceId, versionKey };
  }
}

export async function claimDrivePdfUploadJob(input: {
  jobId: string;
  tenantId: string;
  invoiceId: string;
  versionKey: string;
}): Promise<ClaimedDrivePdfUploadJob | null> {
  await connectToDatabase();
  if (!Types.ObjectId.isValid(input.jobId) || !Types.ObjectId.isValid(input.invoiceId) ||
      !Types.ObjectId.isValid(input.tenantId)) return null;
  const now = new Date();
  const tenant = await TenantModel.findById(input.tenantId).select("activeDriveConnectionId").lean();
  const connectionId = tenant?.activeDriveConnectionId?.toString();
  const connection = connectionId
    ? await DriveConnectionModel.findOne({
        _id: connectionId,
        tenantId: input.tenantId,
        isActive: true,
        authStatus: { $ne: "REAUTH_REQUIRED" },
      })
        .select("_id")
        .lean()
    : null;
  if (!connection) {
    await InvoicePdfFileModel.updateOne(
      {
        _id: input.jobId,
        tenantId: input.tenantId,
        invoiceId: input.invoiceId,
        versionKey: input.versionKey,
        state: { $ne: "UPLOADED" },
      },
      {
        $set: { state: "PAUSED", lastError: "" },
        $unset: { lockToken: "", lockExpiresAt: "", connectionId: "", nextAttemptAt: "" },
      },
    );
    return null;
  }
  const invoice = await InvoiceModel.findOne({
    _id: input.invoiceId,
    tenantId: input.tenantId,
    status: "FINAL",
    isDeleted: { $ne: true },
  })
    .select("finalizedBy")
    .lean();
  if (!invoice?.finalizedBy) return null;
  const lockToken = randomBytes(16).toString("hex");
  const job = await InvoicePdfFileModel.findOneAndUpdate(
    {
      _id: input.jobId,
      tenantId: input.tenantId,
      invoiceId: input.invoiceId,
      versionKey: input.versionKey,
      state: { $in: ["PENDING", "FAILED"] },
      attemptCount: { $lt: MAX_UPLOAD_ATTEMPTS },
      $and: [
        { $or: [{ lockExpiresAt: { $exists: false } }, { lockExpiresAt: { $lte: now } }] },
        { $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }] },
      ],
    },
    {
      $set: {
        state: "PENDING",
        connectionId: connection._id,
        lockToken,
        lockExpiresAt: new Date(now.getTime() + UPLOAD_LEASE_MS),
        lastAttemptAt: now,
      },
      $unset: { lastError: "", nextAttemptAt: "" },
    },
    { new: true },
  )
    .select("filename")
    .lean();
  if (!job) return null;
  return {
    jobId: input.jobId,
    tenantId: input.tenantId,
    invoiceId: input.invoiceId,
    versionKey: input.versionKey,
    filename: job.filename,
    lockToken,
    finalizedBy: invoice.finalizedBy.toString(),
  };
}

export async function renewDrivePdfUploadLease(
  job: Pick<ClaimedDrivePdfUploadJob, "jobId" | "tenantId" | "lockToken">,
): Promise<boolean> {
  await connectToDatabase();
  const result = await InvoicePdfFileModel.updateOne(
    { _id: job.jobId, tenantId: job.tenantId, lockToken: job.lockToken, state: "PENDING" },
    { $set: { lockExpiresAt: new Date(Date.now() + UPLOAD_LEASE_MS) } },
  );
  return result.modifiedCount === 1;
}

export async function releaseDrivePdfUploadLease(
  job: Pick<ClaimedDrivePdfUploadJob, "jobId" | "tenantId" | "lockToken">,
): Promise<void> {
  await InvoicePdfFileModel.updateOne(
    { _id: job.jobId, tenantId: job.tenantId, lockToken: job.lockToken, state: "PENDING" },
    { $unset: { lockToken: "", lockExpiresAt: "" } },
  );
}

export async function markDrivePdfRenderFailed(
  job: Pick<ClaimedDrivePdfUploadJob, "jobId" | "tenantId" | "lockToken">,
): Promise<void> {
  const row = await InvoicePdfFileModel.findOne({
    _id: job.jobId,
    tenantId: job.tenantId,
    lockToken: job.lockToken,
    state: "PENDING",
  })
    .select("attemptCount")
    .lean();
  if (!row) return;
  const attemptCount = row.attemptCount + 1;
  const canRetry = attemptCount < MAX_UPLOAD_ATTEMPTS;
  await InvoicePdfFileModel.updateOne(
    { _id: job.jobId, tenantId: job.tenantId, lockToken: job.lockToken },
    {
      $set: {
        state: "FAILED",
        attemptCount,
        lastError: "PDF_RENDER_FAILED",
        ...(canRetry ? { nextAttemptAt: new Date(Date.now() + retryDelayMs(attemptCount)) } : {}),
      },
      $unset: { lockToken: "", lockExpiresAt: "" },
    },
  );
}

export async function dispatchDrivePdfUploadJob(job: {
  jobId: string;
  tenantId: string;
  invoiceId: string;
  versionKey: string;
}): Promise<boolean> {
  const secret = process.env.DRIVE_PDF_WORKER_SECRET?.trim();
  const baseUrl = getDriveWorkerOrigin();
  if (!secret || !baseUrl) return false;
  try {
    await connectToDatabase();
    const pending = await InvoicePdfFileModel.findOne({
      _id: job.jobId,
      tenantId: job.tenantId,
      invoiceId: job.invoiceId,
      versionKey: job.versionKey,
      state: "PENDING",
    })
      .select("_id")
      .lean();
    if (!pending) return false;
    const response = await fetch(new URL("/.netlify/functions/drive-pdf-upload-background", baseUrl), {
      method: "POST",
      redirect: "error",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(5_000),
    });
    return response.status === 202;
  } catch {
    return false;
  }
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
        media: { mimeType: "application/pdf", body: Readable.from([input.bytes]) },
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
  const tenant = await TenantModel.findById(ctx.tenantId).select("activeDriveConnectionId").lean();
  const connectionId = tenant?.activeDriveConnectionId?.toString();
  const connection = connectionId
    ? await DriveConnectionModel.findOne({
        _id: connectionId,
        tenantId: ctx.tenantId,
        isActive: true,
        authStatus: { $ne: "REAUTH_REQUIRED" },
      })
        .select("_id")
        .lean()
    : null;
  if (!connection) {
    await InvoicePdfFileModel.updateMany(
      { tenantId: ctx.tenantId, state: { $in: ["PENDING", "FAILED"] } },
      {
        $set: { state: "PAUSED", lastError: "" },
        $unset: { connectionId: "", nextAttemptAt: "", lockToken: "", lockExpiresAt: "" },
      },
    );
    return { attempted: 0, uploaded: 0, retryScheduled: 0, reconnectRequired: true };
  }

  const eligible = await InvoicePdfFileModel.find({
    tenantId: ctx.tenantId,
    $or: [
      { state: { $in: ["PAUSED", "FAILED"] } },
      {
        state: "PENDING",
        $or: [{ lockExpiresAt: { $exists: false } }, { lockExpiresAt: { $lte: new Date() } }],
      },
    ],
  })
    .sort({ updatedAt: 1 })
    .limit(Math.max(1, Math.min(limit, 25)))
    .select("_id tenantId invoiceId versionKey")
    .lean();

  const summary: DrivePdfRetrySummary = {
    attempted: 0,
    uploaded: 0,
    retryScheduled: 0,
    reconnectRequired: false,
  };
  for (const job of eligible) {
    const updated = await InvoicePdfFileModel.updateOne(
      {
        _id: job._id,
        tenantId: ctx.tenantId,
        state: { $ne: "UPLOADED" },
        $or: [
          { state: { $in: ["PAUSED", "FAILED"] } },
          { state: "PENDING", $or: [{ lockExpiresAt: { $exists: false } }, { lockExpiresAt: { $lte: new Date() } }] },
        ],
      },
      {
        $set: {
          state: "PENDING",
          connectionId: connection._id,
          attemptCount: 0,
          lastError: "",
        },
        $unset: { nextAttemptAt: "", lockToken: "", lockExpiresAt: "" },
      },
    );
    if (updated.modifiedCount !== 1) continue;
    summary.attempted += 1;
    if (!(await dispatchDrivePdfUploadJob({
      jobId: job._id.toString(),
      tenantId: ctx.tenantId,
      invoiceId: job.invoiceId.toString(),
      versionKey: job.versionKey,
    }))) {
      summary.retryScheduled += 1;
    }
  }
  return summary;
}

export async function getTenantDrivePdfUploadCounts(tenantId: string): Promise<{
  pending: number;
  paused: number;
  retryable: number;
  uploaded: number;
  failed: number;
}> {
  await connectToDatabase();
  const [pending, paused, retryable, uploaded, failed] = await Promise.all([
    InvoicePdfFileModel.countDocuments({ tenantId, state: "PENDING" }),
    InvoicePdfFileModel.countDocuments({ tenantId, state: "PAUSED" }),
    InvoicePdfFileModel.countDocuments({
      tenantId,
      state: "FAILED",
      attemptCount: { $lt: MAX_UPLOAD_ATTEMPTS },
    }),
    InvoicePdfFileModel.countDocuments({ tenantId, state: "UPLOADED" }),
    InvoicePdfFileModel.countDocuments({
      tenantId,
      state: "FAILED",
      attemptCount: { $gte: MAX_UPLOAD_ATTEMPTS },
    }),
  ]);
  return { pending, paused, retryable, uploaded, failed };
}
