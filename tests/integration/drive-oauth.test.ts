import "./setup";

import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationError } from "@/lib/errors";
import { startMemoryMongo, stopMemoryMongo, resetMemoryMongo } from "./setup";

const provider = vi.hoisted(() => {
  const state = { credentials: {} as Record<string, string> };
  return {
    state,
    generateAuthUrl: vi.fn((options: { state: string }) => `https://accounts.google.test/auth?state=${options.state}`),
    getToken: vi.fn(),
    setCredentials: vi.fn((credentials: Record<string, string>) => {
      state.credentials = credentials;
    }),
    revokeCredentials: vi.fn(),
    getDriveAccountEmail: vi.fn(),
    ensureInvoiceStudioFolder: vi.fn(),
  };
});

vi.mock("@/lib/drive/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/client")>();
  return {
    ...actual,
    createDriveOAuthClient: () => ({
      generateAuthUrl: provider.generateAuthUrl,
      getToken: provider.getToken,
      setCredentials: provider.setCredentials,
      revokeCredentials: provider.revokeCredentials,
      credentials: provider.state.credentials,
    }),
    getDriveAccountEmail: provider.getDriveAccountEmail,
    ensureInvoiceStudioFolder: provider.ensureInvoiceStudioFolder,
  };
});

import {
  createDriveAuthorizationUrl,
  disconnectDriveForTenant,
  exchangeDriveAuthorizationCode,
  getDriveConnectionStatus,
  getDriveOAuthClientForTenant,
  markDriveConnectionRequiresReauth,
} from "@/lib/drive/oauth";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { DriveOAuthStateModel } from "@/models/drive-oauth-state.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";

const encryptionKey = Buffer.alloc(32, 0x61).toString("base64");

describe("Drive OAuth service", () => {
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
    vi.stubEnv("GOOGLE_DRIVE_CLIENT_ID", "drive-client-id");
    vi.stubEnv("GOOGLE_DRIVE_CLIENT_SECRET", "drive-client-secret");
    vi.stubEnv("GOOGLE_DRIVE_REDIRECT_URI", "http://localhost:3000/api/drive/oauth/callback");
    vi.stubEnv("GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY", encryptionKey);
    vi.stubEnv("DRIVE_PDF_WORKER_SECRET", "integration-worker-secret-32-character-minimum");
    provider.getToken.mockReset();
    provider.setCredentials.mockClear();
    provider.revokeCredentials.mockReset().mockResolvedValue(undefined);
    provider.state.credentials = {};
    provider.getDriveAccountEmail.mockReset();
    provider.ensureInvoiceStudioFolder.mockReset();
    provider.getToken.mockResolvedValue({
      tokens: { refresh_token: "refresh-token-one" },
    });
    provider.getDriveAccountEmail.mockResolvedValue("drive-owner@example.com");
    provider.ensureInvoiceStudioFolder.mockResolvedValue("drive-folder-1");

    const tenant = await TenantModel.create({
      name: "Drive tenant",
      companyProfile: { name: "Drive tenant" },
      onboardingCompleted: false,
    });
    tenantId = tenant._id.toString();
    otherTenantId = new Types.ObjectId().toString();
    userId = new Types.ObjectId().toString();
  });

  it("rejects invalid, expired, and replayed state before saving a connection", async () => {
    await expect(
      exchangeDriveAuthorizationCode({
        code: "auth-code",
        state: "forged-state",
        tenantId,
        userId,
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "onboarding" });
    const state = new URL(url).searchParams.get("state");
    expect(state).toBeTruthy();
    await DriveOAuthStateModel.updateOne(
      { tenantId, userId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    await expect(
      exchangeDriveAuthorizationCode({ code: "expired-code", state: state!, tenantId, userId }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await DriveConnectionModel.countDocuments({ tenantId })).toBe(0);
  });

  it("exchanges valid state once and persists encrypted tenant connection", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });
    const state = new URL(url).searchParams.get("state")!;
    const connected = await exchangeDriveAuthorizationCode({
      code: "auth-code",
      state,
      tenantId,
      userId,
    });

    expect(connected).toMatchObject({ accountEmail: "drive-owner@example.com" });
    expect(await DriveOAuthStateModel.countDocuments({ tenantId, consumedAt: { $ne: null } })).toBe(1);
    const saved = await DriveConnectionModel.findOne({ tenantId })
      .select(
        "+encryptedRefreshToken +encryptedRefreshToken.ciphertext +encryptedRefreshToken.iv +encryptedRefreshToken.authTag",
      )
      .lean();
    expect(saved?.encryptedRefreshToken.ciphertext).not.toBe("refresh-token-one");
    expect(saved?.encryptedRefreshToken).toMatchObject({
      iv: expect.any(String),
      authTag: expect.any(String),
    });
    expect((await getDriveConnectionStatus(tenantId)).accountEmail).toBe("drive-owner@example.com");
    await expect(
      exchangeDriveAuthorizationCode({ code: "auth-code", state, tenantId, userId }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("resumes paused invoice upload jobs after a tenant reconnects", async () => {
    const invoiceId = new Types.ObjectId();
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId,
      versionKey: "pdf-v3-FINAL-paused",
      filename: "INV-1.pdf",
      state: "PAUSED",
      attemptCount: 0,
    });
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });

    await exchangeDriveAuthorizationCode({
      code: "auth-code",
      state: new URL(url).searchParams.get("state")!,
      tenantId,
      userId,
    });

    expect(
      await InvoicePdfFileModel.findOne({ tenantId, invoiceId })
        .select("state connectionId")
        .lean(),
    ).toMatchObject({
      state: "PENDING",
      connectionId: (await DriveConnectionModel.findOne({ tenantId }).lean())!._id,
    });
  });

  it("restores the tenant refresh token into a server-side Drive OAuth client", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });
    await exchangeDriveAuthorizationCode({
      code: "auth-code",
      state: new URL(url).searchParams.get("state")!,
      tenantId,
      userId,
    });

    await getDriveOAuthClientForTenant(tenantId);

    expect(provider.state.credentials).toEqual({ refresh_token: "refresh-token-one" });
  });

  it("marks reconnect-required state only on the matching tenant connection", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });
    await exchangeDriveAuthorizationCode({
      code: "auth-code",
      state: new URL(url).searchParams.get("state")!,
      tenantId,
      userId,
    });
    const connection = await DriveConnectionModel.findOne({ tenantId }).lean();
    expect(connection?.authStatus).toBe("CONNECTED");

    await markDriveConnectionRequiresReauth(connection!._id.toString(), otherTenantId);
    expect(
      (await DriveConnectionModel.findOne({ _id: connection!._id, tenantId }).lean())?.authStatus,
    ).toBe("CONNECTED");

    await markDriveConnectionRequiresReauth(connection!._id.toString(), tenantId);
    expect(
      (await DriveConnectionModel.findOne({ _id: connection!._id, tenantId }).lean())?.authStatus,
    ).toBe("REAUTH_REQUIRED");
  });

  it("disconnects locally even when Google credential revocation fails", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });
    await exchangeDriveAuthorizationCode({
      code: "auth-code",
      state: new URL(url).searchParams.get("state")!,
      tenantId,
      userId,
    });
    provider.revokeCredentials.mockRejectedValueOnce(new Error("provider unavailable"));

    await expect(disconnectDriveForTenant(tenantId)).resolves.toBeUndefined();

    expect(provider.revokeCredentials).toHaveBeenCalledOnce();
    expect(await DriveConnectionModel.countDocuments({ tenantId, isActive: true })).toBe(0);
    expect(await getDriveConnectionStatus(tenantId)).toEqual({ connected: false });
  });

  it("rejects token exchange without a refresh token", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "onboarding" });
    provider.getToken.mockResolvedValueOnce({ tokens: { access_token: "short-lived" } });

    await expect(
      exchangeDriveAuthorizationCode({
        code: "auth-code-without-refresh",
        state: new URL(url).searchParams.get("state")!,
        tenantId,
        userId,
      }),
    ).rejects.toThrow(/refresh token/i);
    expect(await DriveConnectionModel.countDocuments({ tenantId })).toBe(0);
  });

  it("does not persist a connection when Google rejects the authorization code", async () => {
    const url = await createDriveAuthorizationUrl({ tenantId, userId, returnTo: "settings" });
    provider.getToken.mockRejectedValueOnce(new Error("invalid_grant"));

    await expect(
      exchangeDriveAuthorizationCode({
        code: "rejected-code",
        state: new URL(url).searchParams.get("state")!,
        tenantId,
        userId,
      }),
    ).rejects.toThrow("invalid_grant");
    expect(await DriveConnectionModel.countDocuments({ tenantId })).toBe(0);
  });

  it("does not expose another tenant connection through status lookup", async () => {
    await DriveConnectionModel.create({
      tenantId: new Types.ObjectId(tenantId),
      accountEmail: "drive-owner@example.com",
      folderId: "drive-folder-1",
      encryptedRefreshToken: {
        ciphertext: "ciphertext",
        iv: "iv",
        authTag: "auth-tag",
      },
      connectedBy: new Types.ObjectId(userId),
      isActive: true,
    });

    expect(await getDriveConnectionStatus(otherTenantId)).toEqual({ connected: false });
  });
});
