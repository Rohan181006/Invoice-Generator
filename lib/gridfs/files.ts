import mongoose, { Types } from "mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { getDatabase } from "@/lib/db/mongoose";
import { assertFileTenant, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";

export const TENANT_FILES_BUCKET = "tenant_files";
export const INVOICE_PDFS_BUCKET = "invoice_pdfs";
export const PRIVACY_EXPORTS_BUCKET = "privacy_exports";
export const MAX_TENANT_FILE_SIZE = 2 * 1024 * 1024;
export const ALLOWED_TENANT_FILE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type TenantFileKind = "logo" | "signature";

type TenantFileMetadata = {
  tenantId: string;
  kind: TenantFileKind;
  originalName: string;
  contentType: string;
};

type GridFsFileDocument = {
  _id: Types.ObjectId;
  filename: string;
  length: number;
  metadata: TenantFileMetadata;
};

type CachedPdfMetadata = {
  tenantId: string;
  invoiceId: string;
  versionKey: string;
};

type CachedPdfFileDocument = {
  _id: Types.ObjectId;
  length: number;
  metadata: CachedPdfMetadata;
};

const globalForGridFs = globalThis as typeof globalThis & {
  gridFsIndexesReady?: Promise<void>;
};

export async function ensureGridFsIndexes(): Promise<void> {
  if (!globalForGridFs.gridFsIndexesReady) {
    globalForGridFs.gridFsIndexesReady = (async () => {
      const db = await getDatabase();
      await Promise.all([
        db.collection(`${TENANT_FILES_BUCKET}.files`).createIndex({ "metadata.tenantId": 1 }),
        db
          .collection(`${INVOICE_PDFS_BUCKET}.files`)
          .createIndex({ "metadata.tenantId": 1, "metadata.invoiceId": 1, "metadata.versionKey": 1 }),
      ]);
    })().catch((err) => {
      globalForGridFs.gridFsIndexesReady = undefined;
      throw err;
    });
  }
  await globalForGridFs.gridFsIndexesReady;
}

async function getBucket(bucketName = TENANT_FILES_BUCKET) {
  const db = await getDatabase();
  return new mongoose.mongo.GridFSBucket(db as never, { bucketName });
}

async function filesCollection() {
  const db = await getDatabase();
  return db.collection<GridFsFileDocument>(`${TENANT_FILES_BUCKET}.files`);
}

export async function uploadTenantFile(
  ctx: TenantContext,
  input: {
    buffer: Buffer;
    filename: string;
    contentType: string;
    kind: TenantFileKind;
  },
): Promise<string> {
  if (input.buffer.byteLength === 0 || input.buffer.byteLength > MAX_TENANT_FILE_SIZE) {
    throw new ValidationError("File must be between 1 byte and 2 MB");
  }
  if (!ALLOWED_TENANT_FILE_TYPES.includes(input.contentType as (typeof ALLOWED_TENANT_FILE_TYPES)[number])) {
    throw new ValidationError("Only PNG, JPG and WEBP images are allowed");
  }

  await ensureGridFsIndexes();

  const id = new Types.ObjectId();
  const metadata: TenantFileMetadata = {
    tenantId: ctx.tenantId,
    kind: input.kind,
    originalName: input.filename,
    contentType: input.contentType,
  };

  const bucket = await getBucket();
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openUploadStream(input.filename, {
      id,
      metadata,
      contentType: input.contentType,
    });
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.end(input.buffer);
  });

  return id.toHexString();
}

export async function getTenantFile(ctx: TenantContext, fileId: string) {
  const id = toObjectId(fileId, "fileId");
  const file = await (
    await filesCollection()
  ).findOne(
    { _id: id, "metadata.tenantId": ctx.tenantId },
    { projection: { _id: 1, filename: 1, length: 1, metadata: 1 } },
  );

  if (!file) {
    throw new NotFoundError("File not found");
  }
  assertFileTenant(file.metadata, ctx);

  const bucket = await getBucket();
  return {
    filename: file.filename,
    contentType: file.metadata.contentType,
    length: file.length,
    stream: bucket.openDownloadStream(id),
  };
}

export async function deleteTenantFile(ctx: TenantContext, fileId: string): Promise<void> {
  const id = toObjectId(fileId, "fileId");
  const file = await (
    await filesCollection()
  ).findOne(
    { _id: id, "metadata.tenantId": ctx.tenantId },
    { projection: { _id: 1, metadata: 1 } },
  );

  if (!file) {
    return;
  }
  assertFileTenant(file.metadata, ctx);

  const bucket = await getBucket();
  await bucket.delete(id);
}

export async function getCachedInvoicePdf(
  ctx: TenantContext,
  invoiceId: string,
  versionKey: string,
): Promise<Buffer | null> {
  const db = await getDatabase();
  const doc = await db
    .collection<CachedPdfFileDocument>(`${INVOICE_PDFS_BUCKET}.files`)
    .findOne(
      {
        "metadata.tenantId": ctx.tenantId,
        "metadata.invoiceId": invoiceId,
        "metadata.versionKey": versionKey,
      },
      { projection: { _id: 1 } },
    );

  if (!doc) {
    return null;
  }

  const bucket = await getBucket(INVOICE_PDFS_BUCKET);
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openDownloadStream(doc._id);
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve());
  });
  return Buffer.concat(chunks);
}

export async function saveCachedInvoicePdf(
  ctx: TenantContext,
  invoiceId: string,
  versionKey: string,
  pdfBuffer: Buffer,
): Promise<void> {
  await ensureGridFsIndexes();
  const bucket = await getBucket(INVOICE_PDFS_BUCKET);
  const metadata: CachedPdfMetadata = {
    tenantId: ctx.tenantId,
    invoiceId,
    versionKey,
  };
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openUploadStream(`${invoiceId}-${versionKey}.pdf`, {
      metadata,
      contentType: "application/pdf",
    });
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.end(pdfBuffer);
  });
}

export async function deleteCachedInvoicePdfs(
  ctx: TenantContext,
  invoiceId: string,
): Promise<void> {
  const db = await getDatabase();
  const docs = await db
    .collection<CachedPdfFileDocument>(`${INVOICE_PDFS_BUCKET}.files`)
    .find(
      {
        "metadata.tenantId": ctx.tenantId,
        "metadata.invoiceId": invoiceId,
      },
      { projection: { _id: 1 } },
    )
    .toArray();

  if (docs.length === 0) {
    return;
  }

  const bucket = await getBucket(INVOICE_PDFS_BUCKET);
  await Promise.all(
    docs.map((doc) =>
      bucket.delete(doc._id).catch(() => {
        void 0;
      }),
    ),
  );
}

type PrivacyExportMetadata = {
  userId: string;
  tenantId?: string;
  jobId: string;
  contentType: string;
};

export async function savePrivacyExportFile(input: {
  userId: string;
  tenantId?: string;
  jobId: string;
  filename: string;
  contentType: string;
  buffer: Buffer;
}): Promise<string> {
  const bucket = await getBucket(PRIVACY_EXPORTS_BUCKET);
  const id = new Types.ObjectId();
  const metadata: PrivacyExportMetadata = {
    userId: input.userId,
    ...(input.tenantId ? { tenantId: input.tenantId } : {}),
    jobId: input.jobId,
    contentType: input.contentType,
  };
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openUploadStreamWithId(id, input.filename, {
      metadata,
      contentType: input.contentType,
    });
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.end(input.buffer);
  });
  return id.toString();
}

export async function readPrivacyExportFile(input: {
  fileId: string;
  userId: string;
  tenantId?: string;
}): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
  const db = await getDatabase();
  const objectId = toObjectId(input.fileId, "fileId");
  const doc = await db
    .collection<{ _id: Types.ObjectId; filename: string; metadata?: PrivacyExportMetadata }>(
      `${PRIVACY_EXPORTS_BUCKET}.files`,
    )
    .findOne({ _id: objectId });

  if (!doc || doc.metadata?.userId !== input.userId) {
    throw new NotFoundError("Export file not found");
  }
  if (doc.metadata.tenantId && input.tenantId && doc.metadata.tenantId !== input.tenantId) {
    throw new NotFoundError("Export file not found");
  }

  const bucket = await getBucket(PRIVACY_EXPORTS_BUCKET);
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openDownloadStream(objectId);
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve());
  });

  return {
    buffer: Buffer.concat(chunks),
    filename: doc.filename,
    contentType: doc.metadata?.contentType ?? "application/json",
  };
}

export async function findPrivacyExportFileIds(ctx: TenantContext, fileIds: string[]): Promise<Set<string>> {
  const ids = fileIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  if (!ids.length) return new Set();
  const db = await getDatabase();
  const files = await db.collection<{ _id: Types.ObjectId }>(`${PRIVACY_EXPORTS_BUCKET}.files`).find({
    _id: { $in: ids },
    "metadata.userId": ctx.userId,
    $or: [{ "metadata.tenantId": ctx.tenantId }, { "metadata.tenantId": { $exists: false } }],
  }, { projection: { _id: 1 } }).toArray();
  return new Set(files.map((file) => file._id.toString()));
}

export async function deletePrivacyExportFile(fileId: string): Promise<void> {
  const objectId = toObjectId(fileId, "fileId");
  const db = await getDatabase();
  await db.collection(`${PRIVACY_EXPORTS_BUCKET}.chunks`).deleteMany({ files_id: objectId });
  await db.collection(`${PRIVACY_EXPORTS_BUCKET}.files`).deleteOne({ _id: objectId });
}

export async function deleteAllTenantGridFsFiles(tenantId: string): Promise<number> {
  const db = await getDatabase();
  let deletedCount = 0;

  for (const bucketName of [TENANT_FILES_BUCKET, INVOICE_PDFS_BUCKET, PRIVACY_EXPORTS_BUCKET]) {
    const files = db.collection<{ _id: Types.ObjectId }>(`${bucketName}.files`);
    const chunks = db.collection(`${bucketName}.chunks`);
    const scope = { "metadata.tenantId": tenantId };
    for await (const file of files.find(scope, { projection: { _id: 1 } })) {
      // Keep the file record so an interrupted chunk deletion can be retried.
      await chunks.deleteMany({ files_id: file._id });
      const removed = await files.deleteOne({ _id: file._id, ...scope });
      deletedCount += removed.deletedCount;
    }
  }
  return deletedCount;
}
