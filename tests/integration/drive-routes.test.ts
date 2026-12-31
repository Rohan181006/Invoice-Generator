import "./setup";

import { Types } from "mongoose";
import { createHash } from "node:crypto";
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
const oauthService = vi.hoisted(() => ({
  exchangeDriveAuthorizationCode: vi.fn(),
}));

vi.mock("@/lib/drive/invoice-pdfs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/invoice-pdfs")>();
  return { ...actual, retryTenantDrivePdfUploads: retryService.retryTenantDrivePdfUploads };
});
vi.mock("@/lib/drive/oauth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/oauth")>();
  return { ...actual, exchangeDriveAuthorizationCode: oauthService.exchangeDriveAuthorizationCode };
});

import { GET as driveStatus } from "@/app/api/drive/status/route";
import { POST as disconnectDrive } from "@/app/api/drive/disconnect/route";
import { POST as retryDrive } from "@/app/api/drive/retry/route";
import { GET as driveCallback } from "@/app/api/drive/oauth/callback/route";
import { PATCH as patchCompanyProfile } from "@/app/api/company/profile/route";
import { POST as completeOnboarding } from "@/app/api/company/onboarding/complete/route";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";
import { DriveOAuthStateModel } from "@/models/drive-oauth-state.model";
import { createTenantWithOwner } from "@/services/tenant.service";
import { VALID_COMPANY_FIXTURE } from "../fixtures/invoice-fixtures";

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
    oauthService.exchangeDriveAuthorizationCode.mockReset().mockResolvedValue({
      accountEmail: "drive-owner@example.com",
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
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-paused",
      filename: "paused.pdf",
      state: "PAUSED",
      attemptCount: 0,
    });
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-uploaded",
      filename: "uploaded.pdf",
      state: "UPLOADED",
      attemptCount: 1,
      driveFileId: "safe-id",
    });
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-failed",
      filename: "failed.pdf",
      state: "FAILED",
      attemptCount: 5,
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
      uploads: { pending: 0, paused: 1, retryable: 1, uploaded: 1, failed: 1 },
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

  it("pauses pending tenant uploads when Drive disconnects", async () => {
    const connection = await DriveConnectionModel.create({
      tenantId: new Types.ObjectId(tenantId),
      accountEmail: "drive-owner@example.com",
      folderId: "folder-id",
      encryptedRefreshToken: { ciphertext: "cipher", iv: "iv", authTag: "tag" },
      connectedBy: new Types.ObjectId(userId),
      isActive: true,
    });
    await TenantModel.updateOne({ _id: tenantId }, { $set: { activeDriveConnectionId: connection._id } });
    const job = await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "version-pending",
      connectionId: connection._id,
      filename: "invoice.pdf",
      state: "PENDING",
      attemptCount: 0,
      lockToken: "worker-lock",
      lockExpiresAt: new Date(Date.now() + 30_000),
    });

    expect((await disconnectDrive()).status).toBe(200);

    const paused = await InvoicePdfFileModel.findOne({ _id: job._id, tenantId })
      .select("state connectionId lockToken")
      .lean();
    expect(paused?.state).toBe("PAUSED");
    expect(paused).not.toHaveProperty("connectionId");
    expect(paused).not.toHaveProperty("lockToken");
  });

  it("saves onboarding profile without completing setup before Drive connects", async () => {
    const { owner, tenant } = await createTenantWithOwner({
      companyName: "New onboarding company",
      name: "Onboarding owner",
      email: "onboarding-owner@example.com",
      password: "StrongPassword1!",
    });
    setSessionIdentity({
      id: owner._id.toString(),
      tenantId: tenant._id.toString(),
      role: "OWNER",
      onboardingComplete: false,
    });

    const response = await patchCompanyProfile(
      makeJsonRequest(
        "http://localhost:3000/api/company/profile",
        "PATCH",
        VALID_COMPANY_FIXTURE,
      ),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.onboardingComplete).toBe(false);
    expect((await TenantModel.findById(tenant._id).lean())?.onboardingCompleted).toBe(false);
    expect((await UserModel.findById(owner._id).lean())?.onboardingComplete).toBe(false);
  });

  it("requires a verified active Drive connection before completing onboarding", async () => {
    const { owner, tenant } = await createTenantWithOwner({
      companyName: "Drive required company",
      name: "Drive required owner",
      email: "drive-required-owner@example.com",
      password: "StrongPassword1!",
    });
    setSessionIdentity({
      id: owner._id.toString(),
      tenantId: tenant._id.toString(),
      role: "OWNER",
      onboardingComplete: false,
    });

    const denied = await completeOnboarding();
    expect(denied.status).toBe(409);
    expect((await TenantModel.findById(tenant._id).lean())?.onboardingCompleted).toBe(false);

    const connection = await DriveConnectionModel.create({
      tenantId: tenant._id,
      accountEmail: "drive-owner@example.com",
      folderId: "folder-id",
      encryptedRefreshToken: { ciphertext: "cipher", iv: "iv", authTag: "tag" },
      connectedBy: owner._id,
      isActive: true,
    });
    await TenantModel.updateOne(
      { _id: tenant._id },
      { $set: { activeDriveConnectionId: connection._id } },
    );

    const allowed = await completeOnboarding();
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({
      tenantId: tenant._id.toString(),
      onboardingComplete: true,
    });
    expect((await TenantModel.findById(tenant._id).lean())?.onboardingCompleted).toBe(true);
    expect((await UserModel.findById(owner._id).lean())?.onboardingComplete).toBe(true);
  });

  it("requires same-origin ADMIN access for onboarding completion", async () => {
    setSessionIdentity({ id: userId, tenantId, role: "STAFF" });
    expect((await completeOnboarding()).status).toBe(403);

    setSessionIdentity({ id: userId, tenantId, role: "ADMIN" });
    setRequestHeaders({ origin: "https://attacker.example" });
    expect((await completeOnboarding()).status).toBe(403);
    resetDefaultHeadersAndCookies();
  });

  it("scopes retry to current tenant and rejects non-admin users", async () => {
    retryService.retryTenantDrivePdfUploads.mockResolvedValueOnce({
      attempted: 2,
      uploaded: 0,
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
      uploaded: 0,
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
    expect(response.headers.get("location")).toContain("/settings/company?drive=authorization-cancelled");
    expect(await DriveConnectionModel.countDocuments({ tenantId })).toBe(0);
  });

  it("returns cancelled Drive onboarding to onboarding using validated OAuth state", async () => {
    const state = "onboarding-cancel-state";
    const oauthState = await DriveOAuthStateModel.create({
      stateHash: createHash("sha256").update(state).digest("hex"),
      codeVerifier: "verifier",
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      returnTo: "onboarding",
      expiresAt: new Date(Date.now() + 60_000),
    });

    const response = await driveCallback(
      makeJsonRequest(
        `http://localhost:3000/api/drive/oauth/callback?error=access_denied&state=${state}`,
        "GET",
      ) as never,
    );

    expect(response.headers.get("location")).toContain("/onboarding?drive=authorization-cancelled");
    expect((await DriveOAuthStateModel.findById(oauthState._id).lean())?.consumedAt).toBeInstanceOf(Date);
  });

  it("redirects Drive callback exchange failures to a safe onboarding retry state", async () => {
    const state = "onboarding-failure-state";
    await DriveOAuthStateModel.create({
      stateHash: createHash("sha256").update(state).digest("hex"),
      codeVerifier: "verifier",
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      returnTo: "onboarding",
      expiresAt: new Date(Date.now() + 60_000),
    });
    oauthService.exchangeDriveAuthorizationCode.mockRejectedValueOnce(new Error("provider details"));

    const response = await driveCallback(
      makeJsonRequest(
        `http://localhost:3000/api/drive/oauth/callback?code=bad-code&state=${state}`,
        "GET",
      ) as never,
    );

    expect(response.headers.get("location")).toContain("/onboarding?drive=authorization-failed");
    expect(await response.text()).not.toContain("provider details");
  });

  it("returns expired onboarding state to onboarding instead of settings", async () => {
    const state = "expired-onboarding-state";
    await DriveOAuthStateModel.create({
      stateHash: createHash("sha256").update(state).digest("hex"),
      codeVerifier: "verifier",
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      returnTo: "onboarding",
      expiresAt: new Date(Date.now() - 60_000),
    });

    const response = await driveCallback(
      makeJsonRequest(
        `http://localhost:3000/api/drive/oauth/callback?code=late-code&state=${state}`,
        "GET",
      ) as never,
    );

    expect(response.headers.get("location")).toContain("/onboarding?drive=authorization-expired");
  });

  it("returns successful settings authorization to the company settings route", async () => {
    const state = "settings-success-state";
    await DriveOAuthStateModel.create({
      stateHash: createHash("sha256").update(state).digest("hex"),
      codeVerifier: "verifier",
      tenantId: new Types.ObjectId(tenantId),
      userId: new Types.ObjectId(userId),
      returnTo: "settings",
      expiresAt: new Date(Date.now() + 60_000),
    });

    const response = await driveCallback(
      makeJsonRequest(
        `http://localhost:3000/api/drive/oauth/callback?code=valid-code&state=${state}`,
        "GET",
      ) as never,
    );

    expect(response.headers.get("location")).toContain("/settings/company?drive=connected");
    expect(oauthService.exchangeDriveAuthorizationCode).toHaveBeenCalledWith({
      code: "valid-code",
      state,
      tenantId,
      userId,
    });
  });
});
