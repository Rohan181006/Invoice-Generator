import { google, type drive_v3 } from "googleapis";
import { validateServerEnv } from "@/lib/env";

function getDriveOAuthConfig() {
  validateServerEnv();
  const { GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REDIRECT_URI } =
    process.env;
  if (!GOOGLE_DRIVE_CLIENT_ID || !GOOGLE_DRIVE_CLIENT_SECRET || !GOOGLE_DRIVE_REDIRECT_URI) {
    throw new Error("Google Drive OAuth is not configured");
  }
  return {
    clientId: GOOGLE_DRIVE_CLIENT_ID,
    clientSecret: GOOGLE_DRIVE_CLIENT_SECRET,
    redirectUri: GOOGLE_DRIVE_REDIRECT_URI,
  };
}

export function createDriveOAuthClient() {
  const config = getDriveOAuthConfig();
  return new google.auth.OAuth2(config.clientId, config.clientSecret, config.redirectUri);
}

export function createDriveApi(auth: InstanceType<typeof google.auth.OAuth2>): drive_v3.Drive {
  return google.drive({ version: "v3", auth });
}

export async function ensureInvoiceStudioFolder(
  auth: InstanceType<typeof google.auth.OAuth2>,
): Promise<string> {
  const drive = createDriveApi(auth);
  const found = await drive.files.list({
    q: "name = 'Invoice Studio' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    pageSize: 100,
    fields: "files(id,name,owners(emailAddress))",
  });
  const existing = found.data.files?.[0]?.id;
  if (existing) return existing;

  const created = await drive.files.create({
    requestBody: {
      name: "Invoice Studio",
      mimeType: "application/vnd.google-apps.folder",
    },
    fields: "id",
  });
  if (!created.data.id) throw new Error("Google Drive did not return the Invoice Studio folder ID");
  return created.data.id;
}

export async function getDriveAccountEmail(
  auth: InstanceType<typeof google.auth.OAuth2>,
  folderId: string,
): Promise<string> {
  const drive = createDriveApi(auth);
  const folder = await drive.files.get({
    fileId: folderId,
    fields: "owners(emailAddress)",
  });
  const email = folder.data.owners?.[0]?.emailAddress?.trim().toLowerCase();
  if (!email) throw new Error("Could not verify Google Drive account email");
  return email;
}
