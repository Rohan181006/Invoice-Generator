import mongoose, { Types } from "mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { getDatabase } from "@/lib/db/mongoose";
import { assertFileTenant, toObjectId } from "@/lib/tenancy/scope";
import type { TenantContext } from "@/lib/tenancy/types";

export const TENANT_FILES_BUCKET = "tenant_files";
export const INVOICE_PDFS_BUCKET = "invoice_pdfs";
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
