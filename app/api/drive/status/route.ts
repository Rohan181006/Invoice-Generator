import { NextResponse } from "next/server";
import { getTenantContext } from "@/lib/tenancy/context";
import { getDriveConnectionStatus } from "@/lib/drive/oauth";
import { getTenantDrivePdfUploadCounts } from "@/lib/drive/invoice-pdfs";
import { driveApiError } from "@/lib/drive/errors";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    const connection = await getDriveConnectionStatus(ctx.tenantId);
    const uploads = await getTenantDrivePdfUploadCounts(ctx.tenantId);
    return NextResponse.json({ ...connection, uploads });
  } catch (error) {
    return driveApiError(error, "Loading Google Drive status failed");
  }
}
