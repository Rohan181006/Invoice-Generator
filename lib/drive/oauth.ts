import { createHash, randomBytes } from "node:crypto";
import { CodeChallengeMethod } from "google-auth-library";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ConflictError, ValidationError } from "@/lib/errors";
import { decryptDriveRefreshToken, encryptDriveRefreshToken } from "@/lib/drive/crypto";
import {
  createDriveOAuthClient,
  ensureInvoiceStudioFolder,
  getDriveAccountEmail,
} from "@/lib/drive/client";
import { DriveConnectionModel } from "@/models/drive-connection.model";
import { DriveOAuthStateModel } from "@/models/drive-oauth-state.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function getEncryptionKey(): string {
  const key = process.env.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY;
  if (!key) throw new Error("Google Drive OAuth is not configured");
  return key;
}

export function createDriveOAuthStateMaterial(): {
  state: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(48).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  return { state, codeVerifier, codeChallenge };
}

export async function createDriveAuthorizationUrl(input: {
  tenantId: string;
  userId: string;
  returnTo: "onboarding" | "settings";
}): Promise<string> {
  await connectToDatabase();
  const tenant = await TenantModel.findById(input.tenantId).select("_id").lean();
  if (!tenant) throw new ValidationError("Tenant not found");
  const { state, codeVerifier, codeChallenge } = createDriveOAuthStateMaterial();
  await DriveOAuthStateModel.create({
    stateHash: createHash("sha256").update(state).digest("hex"),
    codeVerifier,
    tenantId: tenant._id,
    userId: input.userId,
    returnTo: input.returnTo,
    expiresAt: new Date(Date.now() + OAUTH_STATE_TTL_MS),
  });
  return createDriveOAuthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: true,
    scope: ["https://www.googleapis.com/auth/drive.file"],
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
  });
}

export async function exchangeDriveAuthorizationCode(input: {
  code: string;
  state: string;
  tenantId: string;
  userId: string;
}): Promise<{ connectionId: string; accountEmail: string }> {
  await connectToDatabase();
  const stateHash = createHash("sha256").update(input.state).digest("hex");
  const state = await DriveOAuthStateModel.findOneAndUpdate(
    {
      stateHash,
      tenantId: input.tenantId,
      userId: input.userId,
      expiresAt: { $gt: new Date() },
      consumedAt: { $exists: false },
    },
    { $set: { consumedAt: new Date() } },
    { new: false },
  ).select("+codeVerifier");
  if (!state) throw new ValidationError("Drive authorization state is invalid, expired, or already used");

  const oauth = createDriveOAuthClient();
  const { tokens } = await oauth.getToken({
    code: input.code,
    codeVerifier: state.codeVerifier,
  });
  if (!tokens.refresh_token) {
    throw new ValidationError("Google did not return a refresh token. Reconnect and approve offline access.");
  }
  oauth.setCredentials(tokens);
  const folderId = await ensureInvoiceStudioFolder(oauth);
  const accountEmail = await getDriveAccountEmail(oauth, folderId);
  const encryptedRefreshToken = encryptDriveRefreshToken(tokens.refresh_token, getEncryptionKey());
  const tenantObjectId = state.tenantId;
  const connection = await DriveConnectionModel.create({
    tenantId: tenantObjectId,
    accountEmail,
    folderId,
    encryptedRefreshToken,
    connectedBy: state.userId,
    isActive: true,
    authStatus: "CONNECTED",
    connectedAt: new Date(),
  });

  await DriveConnectionModel.updateMany(
    { tenantId: tenantObjectId, _id: { $ne: connection._id }, isActive: true },
    { $set: { isActive: false, disconnectedAt: new Date() } },
  );
  await TenantModel.updateOne(
    { _id: tenantObjectId },
    { $set: { activeDriveConnectionId: connection._id, driveAuthorizedAt: new Date() } },
  );
  await InvoicePdfFileModel.updateMany(
    { tenantId: tenantObjectId, state: "PAUSED" },
    {
      $set: { state: "PENDING", connectionId: connection._id, lastError: "" },
      $unset: { nextAttemptAt: "", lockToken: "", lockExpiresAt: "" },
    },
  );

  return { connectionId: connection._id.toString(), accountEmail };
}

export async function getDriveConnectionStatus(
  tenantId: string,
): Promise<{
  connected: boolean;
  accountEmail?: string;
  connectedAt?: string;
  authStatus?: "CONNECTED" | "REAUTH_REQUIRED";
}> {
  await connectToDatabase();
  const tenant = await TenantModel.findById(tenantId).select("activeDriveConnectionId").lean();
  if (!tenant?.activeDriveConnectionId) return { connected: false };
  const connection = await DriveConnectionModel.findOne({
    _id: tenant.activeDriveConnectionId,
    tenantId,
    isActive: true,
  })
    .select("accountEmail connectedAt authStatus")
    .lean();
  if (!connection) return { connected: false };
  return {
    connected: true,
    accountEmail: connection.accountEmail,
    connectedAt: connection.connectedAt.toISOString(),
    authStatus: connection.authStatus ?? "CONNECTED",
  };
}

export async function disconnectDriveForTenant(tenantId: string): Promise<void> {
  await connectToDatabase();
  const pauseQueuedUploads = async () => {
    await InvoicePdfFileModel.updateMany(
      { tenantId, state: { $in: ["PENDING", "FAILED"] } },
      {
        $set: { state: "PAUSED", lastError: "" },
        $unset: { connectionId: "", nextAttemptAt: "", lockToken: "", lockExpiresAt: "" },
      },
    );
  };
  const tenant = await TenantModel.findById(tenantId).select("activeDriveConnectionId").lean();
  const connectionId = tenant?.activeDriveConnectionId?.toString();
  if (!connectionId) {
    await pauseQueuedUploads();
    return;
  }

  const connection = await DriveConnectionModel.findOne({
    _id: connectionId,
    tenantId,
    isActive: true,
  })
    .select(
      "+encryptedRefreshToken +encryptedRefreshToken.ciphertext +encryptedRefreshToken.iv +encryptedRefreshToken.authTag",
    )
    .lean();
  if (!connection) {
    await TenantModel.updateOne({ _id: tenantId }, { $unset: { activeDriveConnectionId: "" } });
    await pauseQueuedUploads();
    return;
  }

  try {
    const oauth = createDriveOAuthClient();
    oauth.setCredentials({
      refresh_token: decryptDriveRefreshToken(connection.encryptedRefreshToken, getEncryptionKey()),
    });
    await oauth.revokeCredentials();
  } catch {
    // Disconnect remains effective even when Google cannot revoke the credential.
  }

  await DriveConnectionModel.updateOne(
    { _id: connection._id, tenantId, isActive: true },
    {
      $set: { isActive: false, disconnectedAt: new Date() },
      $unset: { encryptedRefreshToken: "" },
    },
  );
  await TenantModel.updateOne({ _id: tenantId }, { $unset: { activeDriveConnectionId: "" } });
  await pauseQueuedUploads();
}

export async function getDriveRefreshToken(connectionId: string, tenantId: string): Promise<string> {
  await connectToDatabase();
  const connection = await DriveConnectionModel.findOne({ _id: connectionId, tenantId, isActive: true })
    .select(
      "+encryptedRefreshToken +encryptedRefreshToken.ciphertext +encryptedRefreshToken.iv +encryptedRefreshToken.authTag",
    )
    .lean();
  if (!connection) throw new ConflictError("Drive connection is unavailable");
  return decryptDriveRefreshToken(connection.encryptedRefreshToken, getEncryptionKey());
}

export async function getDriveOAuthClientForTenant(
  tenantId: string,
): Promise<ReturnType<typeof createDriveOAuthClient>> {
  await connectToDatabase();
  const tenant = await TenantModel.findById(tenantId).select("activeDriveConnectionId").lean();
  const connectionId = tenant?.activeDriveConnectionId?.toString();
  if (!connectionId) throw new ConflictError("Drive connection is unavailable");

  const connection = await DriveConnectionModel.findOne({
    _id: connectionId,
    tenantId,
    isActive: true,
  })
    .select("authStatus")
    .lean();
  if (!connection) throw new ConflictError("Drive connection is unavailable");
  if (connection.authStatus === "REAUTH_REQUIRED") {
    throw new ConflictError("Drive authorization must be renewed");
  }

  const oauth = createDriveOAuthClient();
  oauth.setCredentials({ refresh_token: await getDriveRefreshToken(connectionId, tenantId) });
  return oauth;
}

export async function markDriveConnectionRequiresReauth(
  connectionId: string,
  tenantId: string,
): Promise<void> {
  await connectToDatabase();
  await DriveConnectionModel.updateOne(
    { _id: connectionId, tenantId, isActive: true },
    { $set: { authStatus: "REAUTH_REQUIRED" } },
  );
}
