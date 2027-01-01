import "./setup";
import { Readable } from "node:stream";

import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startMemoryMongo, stopMemoryMongo, resetMemoryMongo } from "./setup";
import { encryptDriveRefreshToken } from "@/lib/drive/crypto";

const provider = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  getCachedPdf: vi.fn(),
}));

vi.mock("@/lib/drive/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/client")>();
  return {
    ...actual,
    createDriveApi: () => ({
      files: {
        list: provider.list,
        create: provider.create,
      },
    }),
  };
});

vi.mock("@/lib/gridfs/files", () => ({
  getCachedInvoicePdf: provider.getCachedPdf,
}));

import {
  claimDrivePdfUploadJob,
  classifyDriveUploadError,
  ensureFinalizedInvoicePdfUploadJob,
  markDrivePdfRenderFailed,
  renewDrivePdfUploadLease,
  releaseDrivePdfUploadLease,
  retryTenantDrivePdfUploads,
  uploadInvoicePdfToDrive,
} from "@/lib/drive/invoice-pdfs";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { InvoiceModel } from "@/models/invoice.model";
import { TenantModel } from "@/models/tenant.model";

const encryptionKey = Buffer.alloc(32, 0x37).toString("base64");

describe("tenant Drive invoice PDF uploads", () => {
  let tenantId: string;
  let otherTenantId: string;
  let userId: string;
  let invoiceId: string;

  beforeAll(async () => {
    await startMemoryMongo({ replicaSet: true });
    await InvoicePdfFileModel.init();
  });

  afterAll(async () => {
    await stopMemoryMongo();
  });

  beforeEach(async () => {
    await resetMemoryMongo();
    vi.stubEnv("DEPLOYMENT_MODE", "PUBLIC");
    vi.stubEnv("GOOGLE_DRIVE_CLIENT_ID", "drive-client-id");
    vi.stubEnv("GOOGLE_DRIVE_CLIENT_SECRET", "drive-client-secret");
    vi.stubEnv("GOOGLE_DRIVE_REDIRECT_URI", "http://localhost:3000/api/drive/oauth/callback");
    vi.stubEnv("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY", encryptionKey);
    vi.stubEnv("DRIVE_PDF_WORKER_SECRET", "integration-worker-secret-32-character-minimum");
    vi.stubEnv("URL", "https://drive-worker.example");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 202 })));
    provider.list.mockReset().mockResolvedValue({ data: { files: [] } });
    provider.create.mockReset().mockResolvedValue({ data: { id: "drive-pdf-1" } });
    provider.getCachedPdf.mockReset().mockResolvedValue(Buffer.from("cached invoice pdf"));

    const tenant = await TenantModel.create({
      name: "Drive upload tenant",
      companyProfile: { name: "Drive upload tenant" },
      onboardingCompleted: true,
    });
    tenantId = tenant._id.toString();
    otherTenantId = new Types.ObjectId().toString();
    userId = new Types.ObjectId().toString();
    invoiceId = new Types.ObjectId().toString();

    const connection = await DriveConnectionModel.create({
      tenantId: tenant._id,
      accountEmail: "drive-owner@example.com",
      folderId: "invoice-studio-folder",
      encryptedRefreshToken: encryptDriveRefreshToken("mock-refresh-token", encryptionKey),
      connectedBy: new Types.ObjectId(userId),
      isActive: true,
    });
    await TenantModel.updateOne(
      { _id: tenant._id },
      { $set: { activeDriveConnectionId: connection._id } },
    );
    await InvoiceModel.collection.insertOne({
      _id: new Types.ObjectId(invoiceId),
      tenantId: tenant._id,
      status: "FINAL",
      finalizedBy: new Types.ObjectId(userId),
    });
  });

  it("uploads finalized invoice PDF into the active tenant folder", async () => {
    const result = await uploadInvoicePdfToDrive({
      tenantId,
      invoiceId,
      versionKey: "pdf-v3-FINAL-1000",
      filename: "INV-001.pdf",
      bytes: Buffer.from("invoice pdf bytes"),
    });

    expect(result).toEqual({ state: "UPLOADED", driveFileId: "drive-pdf-1" });
    expect(provider.create).toHaveBeenCalledWith(
      expect.objectContaining({
        requestBody: expect.objectContaining({
          name: "INV-001.pdf",
          mimeType: "application/pdf",
          parents: ["invoice-studio-folder"],
        }),
        media: expect.objectContaining({ mimeType: "application/pdf", body: expect.any(Readable) }),
      }),
      { timeout: 15_000 },
    );
    expect(provider.list).toHaveBeenCalledWith(
      expect.any(Object),
      { timeout: 15_000 },
    );
    expect(
      await InvoicePdfFileModel.findOne({ tenantId, invoiceId, versionKey: "pdf-v3-FINAL-1000" })
        .select("state driveFileId")
        .lean(),
    ).toMatchObject({ state: "UPLOADED", driveFileId: "drive-pdf-1" });
  });

  it("persists one finalized invoice upload job without requiring Drive to be connected", async () => {
    await TenantModel.updateOne(
      { _id: tenantId },
      { $unset: { activeDriveConnectionId: "" } },
    );
    const ctx = { tenantId, userId, role: "ADMIN" as const };

    const first = await ensureFinalizedInvoicePdfUploadJob(ctx, invoiceId);
    const replay = await ensureFinalizedInvoicePdfUploadJob(ctx, invoiceId);

    expect(first).toEqual(replay);
    expect(first).toMatchObject({ tenantId, invoiceId });
    expect(await InvoicePdfFileModel.countDocuments({ tenantId, invoiceId })).toBe(1);
    const persisted = await InvoicePdfFileModel.findOne({ tenantId, invoiceId })
      .select("state connectionId lastError")
      .lean();
    expect(persisted).toMatchObject({ state: "PAUSED", lastError: "" });
    expect(persisted).not.toHaveProperty("connectionId");
    await expect(claimDrivePdfUploadJob(first)).resolves.toBeNull();
  });

  it("rejects finalized upload-job creation across tenant boundaries", async () => {
    await expect(
      ensureFinalizedInvoicePdfUploadJob(
        { tenantId: otherTenantId, userId, role: "ADMIN" },
        invoiceId,
      ),
    ).rejects.toThrow();
    expect(await InvoicePdfFileModel.countDocuments({ tenantId, invoiceId })).toBe(0);
  });

  it("claims one tenant-scoped job at a time and renews its lease", async () => {
    const job = await ensureFinalizedInvoicePdfUploadJob(
      { tenantId, userId, role: "ADMIN" },
      invoiceId,
    );
    const claims = await Promise.all([
      claimDrivePdfUploadJob(job),
      claimDrivePdfUploadJob(job),
    ]);
    const claim = claims.find(Boolean);

    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(claim).toMatchObject({ jobId: job.jobId, tenantId, invoiceId, finalizedBy: userId });
    await expect(renewDrivePdfUploadLease(claim!)).resolves.toBe(true);
    await releaseDrivePdfUploadLease(claim!);
    await expect(claimDrivePdfUploadJob({ ...job, tenantId: otherTenantId })).resolves.toBeNull();
  });

  it("recovers expired worker leases and stops rendering retries after five attempts", async () => {
    const job = await ensureFinalizedInvoicePdfUploadJob(
      { tenantId, userId, role: "ADMIN" },
      invoiceId,
    );
    const firstClaim = await claimDrivePdfUploadJob(job);
    expect(firstClaim).not.toBeNull();
    await InvoicePdfFileModel.updateOne(
      { _id: job.jobId, tenantId },
      { $set: { lockExpiresAt: new Date(Date.now() - 1000) } },
    );
    const recoveredClaim = await claimDrivePdfUploadJob(job);
    expect(recoveredClaim).not.toBeNull();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await markDrivePdfRenderFailed(recoveredClaim!);
      if (attempt < 4) {
        await InvoicePdfFileModel.updateOne(
          { _id: job.jobId, tenantId },
          { $set: { nextAttemptAt: new Date(Date.now() - 1000) } },
        );
        const nextClaim = await claimDrivePdfUploadJob(job);
        expect(nextClaim).not.toBeNull();
        Object.assign(recoveredClaim!, nextClaim);
      }
    }
    expect(await claimDrivePdfUploadJob(job)).toBeNull();
    expect(
      await InvoicePdfFileModel.findOne({ _id: job.jobId, tenantId })
        .select("state attemptCount lastError")
        .lean(),
    ).toMatchObject({ state: "FAILED", attemptCount: 5, lastError: "PDF_RENDER_FAILED" });
  });

  it("returns the existing upload for repeated requests of one invoice version", async () => {
    const input = {
      tenantId,
      invoiceId,
      versionKey: "pdf-v3-FINAL-1000",
      filename: "INV-001.pdf",
      bytes: Buffer.from("invoice pdf bytes"),
    };
    await uploadInvoicePdfToDrive(input);

    await expect(uploadInvoicePdfToDrive(input)).resolves.toEqual({
      state: "ALREADY_UPLOADED",
      driveFileId: "drive-pdf-1",
    });
    expect(provider.create).toHaveBeenCalledTimes(1);
  });

  it("prevents concurrent requests from creating duplicate Drive files", async () => {
    provider.create.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ data: { id: "drive-pdf-concurrent" } }), 20);
        }),
    );
    const input = {
      tenantId,
      invoiceId,
      versionKey: "pdf-v3-FINAL-1000",
      filename: "INV-001.pdf",
      bytes: Buffer.from("invoice pdf bytes"),
    };

    await Promise.all([uploadInvoicePdfToDrive(input), uploadInvoicePdfToDrive(input)]);

    expect(provider.create).toHaveBeenCalledTimes(1);
  });

  it("recovers an existing Drive file after the upload ledger write fails", async () => {
    provider.list
      .mockResolvedValueOnce({ data: { files: [] } })
      .mockResolvedValueOnce({ data: { files: [{ id: "drive-pdf-remote" }] } });
    const persistSpy = vi
      .spyOn(InvoicePdfFileModel, "updateOne")
      .mockRejectedValueOnce(new Error("temporary database write failure"));
    const input = {
      tenantId,
      invoiceId,
      versionKey: "pdf-v3-FINAL-1000",
      filename: "INV-001.pdf",
      bytes: Buffer.from("invoice pdf bytes"),
    };

    await expect(uploadInvoicePdfToDrive(input)).resolves.toMatchObject({
      state: "RETRY_SCHEDULED",
    });
    await expect(uploadInvoicePdfToDrive(input)).resolves.toEqual({
      state: "UPLOADED",
      driveFileId: "drive-pdf-remote",
    });

    persistSpy.mockRestore();
    expect(provider.create).toHaveBeenCalledTimes(1);
    expect(provider.list).toHaveBeenCalledTimes(2);
    expect(classifyDriveUploadError(new Error("temporary provider failure"))).toBe(
      "PROVIDER_UNAVAILABLE",
    );
  });

  it("persists retry state and dispatches a worker instead of uploading inline on manual retry", async () => {
    provider.create.mockRejectedValueOnce(
      Object.assign(new Error("temporary failure"), { response: { status: 503 } }),
    );
    const input = {
      tenantId,
      invoiceId,
      versionKey: "pdf-v3-FINAL-1000",
      filename: "INV-001.pdf",
      bytes: Buffer.from("invoice pdf bytes"),
    };

    await expect(uploadInvoicePdfToDrive(input)).resolves.toMatchObject({
      state: "RETRY_SCHEDULED",
    });
    const failed = await InvoicePdfFileModel.findOne({ tenantId, invoiceId }).lean();
    expect(failed).toMatchObject({ state: "FAILED", attemptCount: 1 });
    expect(failed?.nextAttemptAt?.getTime()).toBeGreaterThan(Date.now());
    await InvoicePdfFileModel.updateOne(
      { tenantId, invoiceId },
      { $set: { nextAttemptAt: new Date(Date.now() - 1000) } },
    );

    await expect(
      retryTenantDrivePdfUploads({ tenantId, userId, role: "ADMIN" }),
    ).resolves.toMatchObject({ attempted: 1, uploaded: 0, retryScheduled: 0 });
    expect(provider.create).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("retries pending uploads whose lease expired after a worker stopped", async () => {
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(invoiceId),
      versionKey: "pdf-v3-FINAL-1000",
      connectionId: (await DriveConnectionModel.findOne({ tenantId }).lean())!._id,
      filename: "INV-001.pdf",
      state: "PENDING",
      attemptCount: 1,
      lockExpiresAt: new Date(Date.now() - 1000),
    });

    await expect(
      retryTenantDrivePdfUploads({ tenantId, userId, role: "ADMIN" }),
    ).resolves.toMatchObject({ attempted: 1, uploaded: 0 });
    expect(provider.create).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("marks revoked Drive authorization for reconnect without exposing provider text", async () => {
    provider.list.mockRejectedValueOnce(
      Object.assign(new Error("invalid_grant: private provider detail"), {
        response: { status: 401, data: { error: "invalid_grant" } },
      }),
    );

    await expect(
      uploadInvoicePdfToDrive({
        tenantId,
        invoiceId,
        versionKey: "pdf-v3-FINAL-1000",
        filename: "INV-001.pdf",
        bytes: Buffer.from("invoice pdf bytes"),
      }),
    ).resolves.toEqual({ state: "REAUTH_REQUIRED" });
    expect(
      (await DriveConnectionModel.findOne({ tenantId }).select("authStatus").lean())?.authStatus,
    ).toBe("REAUTH_REQUIRED");
    expect(classifyDriveUploadError(Object.assign(new Error("invalid_grant"), {
      response: { status: 401, data: { error: "invalid_grant" } },
    }))).toBe("AUTH_REVOKED");
  });

  it("rejects cross-tenant invoice uploads before calling Google Drive", async () => {
    await expect(
      uploadInvoicePdfToDrive({
        tenantId: otherTenantId,
        invoiceId,
        versionKey: "pdf-v3-FINAL-1000",
        filename: "INV-001.pdf",
        bytes: Buffer.from("invoice pdf bytes"),
      }),
    ).rejects.toThrow();
    expect(provider.create).not.toHaveBeenCalled();
  });
});
