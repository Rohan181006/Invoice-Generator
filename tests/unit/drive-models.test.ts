import { describe, expect, it } from "vitest";
import { validateServerEnv } from "@/lib/env";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";

function baseEnv(overrides: Partial<NodeJS.ProcessEnv> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    DEPLOYMENT_MODE: "PUBLIC",
    MONGODB_URI: "mongodb://localhost:27017/invoice-saas",
    AUTH_SECRET: "a-safe-local-auth-secret-value",
    ...overrides,
  };
}

describe("Drive model and environment contracts", () => {
  it("allows local auth when Drive OAuth is not configured", () => {
    expect(() => validateServerEnv(baseEnv())).not.toThrow();
  });

  it("rejects partial Drive OAuth configuration", () => {
    expect(() =>
      validateServerEnv(baseEnv({ GOOGLE_DRIVE_CLIENT_ID: "drive-client-id" })),
    ).toThrow(/GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REDIRECT_URI, and GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY must all be set together/);
  });

  it("rejects a Drive encryption key that is not a base64 32-byte key", () => {
    expect(() =>
      validateServerEnv(
        baseEnv({
          GOOGLE_DRIVE_CLIENT_ID: "drive-client-id",
          GOOGLE_DRIVE_CLIENT_SECRET: "drive-client-secret",
          GOOGLE_DRIVE_REDIRECT_URI: "http://localhost:3000/api/drive/oauth/callback",
          GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(31).toString("base64"),
        }),
      ),
    ).toThrow(/GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key/);
  });

  it("accepts a complete Drive configuration with a 32-byte key", () => {
    expect(() =>
      validateServerEnv(
        baseEnv({
          GOOGLE_DRIVE_CLIENT_ID: "drive-client-id",
          GOOGLE_DRIVE_CLIENT_SECRET: "drive-client-secret",
          GOOGLE_DRIVE_REDIRECT_URI: "http://localhost:3000/api/drive/oauth/callback",
          GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x7a).toString("base64"),
          DRIVE_PDF_WORKER_SECRET: "a-local-worker-secret-with-at-least-32-characters",
        }),
      ),
    ).not.toThrow();
  });

  it("requires a server-only upload worker secret when Drive uploads are configured", () => {
    const configuredDrive = {
      GOOGLE_DRIVE_CLIENT_ID: "drive-client-id",
      GOOGLE_DRIVE_CLIENT_SECRET: "drive-client-secret",
      GOOGLE_DRIVE_REDIRECT_URI: "http://localhost:3000/api/drive/oauth/callback",
      GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x7a).toString("base64"),
    };
    expect(() => validateServerEnv(baseEnv(configuredDrive))).toThrow(/DRIVE_PDF_WORKER_SECRET/);
    expect(() =>
      validateServerEnv(baseEnv({
        ...configuredDrive,
        DRIVE_PDF_WORKER_SECRET: "a-local-worker-secret-with-at-least-32-characters",
      })),
    ).not.toThrow();
  });

  it("requires encrypted tokens and tenant ownership on Drive connections", () => {
    expect(DriveConnectionModel.schema.path("tenantId")).toBeDefined();
    expect(DriveConnectionModel.schema.path("encryptedRefreshToken.ciphertext")).toBeDefined();
    expect(DriveConnectionModel.schema.path("encryptedRefreshToken.iv")).toBeDefined();
    expect(DriveConnectionModel.schema.path("encryptedRefreshToken.authTag")).toBeDefined();
    expect(DriveConnectionModel.schema.path("refreshToken")).toBeUndefined();
    expect(DriveConnectionModel.schema.path("authStatus")).toBeDefined();
    expect(DriveConnectionModel.schema.indexes()).toContainEqual([
      { tenantId: 1, isActive: 1 },
      expect.objectContaining({}),
    ]);
  });

  it("uniquely keys invoice PDF metadata by tenant, invoice, and version", () => {
    const versionIndex = InvoicePdfFileModel.schema.indexes().find(
      ([keys]) =>
        keys.tenantId === 1 &&
        keys.invoiceId === 1 &&
        keys.versionKey === 1,
    );
    expect(versionIndex?.[1]).toMatchObject({ unique: true });
    expect(InvoicePdfFileModel.schema.path("tenantId")).toBeDefined();
    expect(InvoicePdfFileModel.schema.path("connectionId")).toBeDefined();
    expect(InvoicePdfFileModel.schema.path("attemptCount")).toBeDefined();
    expect(TenantModel.schema.path("activeDriveConnectionId")).toBeDefined();
  });
});
