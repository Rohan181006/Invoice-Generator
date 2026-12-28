import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { driveApiError } from "@/lib/drive/errors";
import { retryTenantDrivePdfUploads } from "@/lib/drive/invoice-pdfs";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";

export async function POST() {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    return NextResponse.json(await retryTenantDrivePdfUploads(ctx));
  } catch (error) {
    return driveApiError(error, "Retrying Google Drive uploads failed");
  }
}
