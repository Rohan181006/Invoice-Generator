import "./setup";

import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeJsonRequest,
  resetDefaultHeadersAndCookies,
  resetMemoryMongo,
  setRequestHeaders,
  setSessionIdentity,
  startMemoryMongo,
  stopMemoryMongo,
} from "./setup";

const retryService = vi.hoisted(() => ({
  retryTenantDrivePdfUploads: vi.fn(),
}));

vi.mock("@/lib/drive/invoice-pdfs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/invoice-pdfs")>();
  return { ...actual, retryTenantDrivePdfUploads: retryService.retryTenantDrivePdfUploads };
});

import { GET as driveStatus } from "@/app/api/drive/status/route";
import { POST as disconnectDrive } from "@/app/api/drive/disconnect/route";
import { POST as retryDrive } from "@/app/api/drive/retry/route";
import { GET as driveCallback } from "@/app/api/drive/oauth/callback/route";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";

describe("Google Drive routes", () => {
  let tenantId: string;
  let otherTenantId: string;
  let userId: string;

  beforeAll(async () => {
    await startMemoryMongo({ replicaSet: true });
  });

  afterAll(async () => {
    await stopMemoryMongo();
  });

  beforeEach(async () => {
    await resetMemoryMongo();
    retryService.retryTenantDrivePdfUploads.mockReset().mockResolvedValue({
      attempted: 0,
      uploaded: 0,
      retryScheduled: 0,
      reconnectRequired: false,
    });
    const tenant = await TenantModel.create({
      name: "Drive route tenant",
      companyProfile: { name: "Drive route tenant" },
      onboardingCompleted: true,
    });
    tenantId = tenant._id.toString();
    otherTenantId = new Types.ObjectId().toString();
    userId = new Types.ObjectId().toString();
    setSessionIdentity({ id: userId, tenantId, role: "ADMIN" });
  });

  it("returns connection and sanitized pending-upload status for current tenant", async () => {
    const connection = await DriveConnectionModel.create({
      tenantId: new Types.ObjectId(tenantId),
      accountEmail: "drive-owner@example.com",
      folderId: "folder-id",
      encryptedRefreshToken: { ciphertext: "cipher", iv: "iv", authTag: "tag" },
      connectedBy: new Types.ObjectId(userId),
      isActive: true,
    });
    await TenantModel.updateOne({ _id: tenantId }, { $set: { activeDriveConnectionId: connection._id } });
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-a",
      connectionId: connection._id,
      filename: "invoice.pdf",
      state: "FAILED",
      attemptCount: 1,
      lastError: "PROVIDER_UNAVAILABLE",
      nextAttemptAt: new Date(Date.now() + 60_000),
    });
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(otherTenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-other",
      connectionId: new Types.ObjectId(),
      filename: "other.pdf",
      state: "FAILED",
      attemptCount: 1,
      lastError: "secret provider detail",
    });

    const response = await driveStatus();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      connected: true,
      accountEmail: "drive-owner@example.com",
      authStatus: "CONNECTED",
      uploads: { pending: 0, failed: 1 },
    });
    expect(JSON.stringify(body)).not.toContain("secret provider detail");
    expect(JSON.stringify(body)).not.toContain("cipher");
  });

  it("requires same-origin ADMIN access before disconnecting Drive", async () => {
    setSessionIdentity({ id: userId, tenantId, role: "STAFF" });
    const denied = await disconnectDrive();
    expect(denied.status).toBe(403);

    setSessionIdentity({ id: userId, tenantId, role: "ADMIN" });
    setRequestHeaders({ origin: "https://attacker.example" });
    const crossOrigin = await disconnectDrive();
    expect(crossOrigin.status).toBe(403);
    resetDefaultHeadersAndCookies();
  });

  it("scopes retry to current tenant and rejects non-admin users", async () => {
    retryService.retryTenantDrivePdfUploads.mockResolvedValueOnce({
      attempted: 2,
      uploaded: 1,
      retryScheduled: 1,
      reconnectRequired: false,
    });
    const response = await retryDrive();

    expect(response.status).toBe(200);
    expect(retryService.retryTenantDrivePdfUploads).toHaveBeenCalledWith(
      { tenantId, userId, role: "ADMIN" },
    );
    expect(await response.json()).toEqual({
      attempted: 2,
      uploaded: 1,
      retryScheduled: 1,
      reconnectRequired: false,
    });

    setSessionIdentity({ id: userId, tenantId, role: "STAFF" });
    expect(
      (await retryDrive()).status,
    ).toBe(403);
  });

  it("handles Google authorization cancellation without connecting an account", async () => {
    const response = await driveCallback(
      makeJsonRequest("http://localhost:3000/api/drive/oauth/callback?error=access_denied", "GET") as never,
    );

    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    expect(response.headers.get("location")).toContain("drive=authorization-cancelled");
    expect(await DriveConnectionModel.countDocuments({ tenantId })).toBe(0);
  });
});
