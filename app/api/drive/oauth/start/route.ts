import { NextResponse, type NextRequest } from "next/server";
import { driveApiError } from "@/lib/drive/errors";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { createDriveAuthorizationUrl } from "@/lib/drive/oauth";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const returnTo = request.nextUrl.searchParams.get("returnTo") === "settings"
      ? "settings"
      : "onboarding";
    const url = await createDriveAuthorizationUrl({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      returnTo,
    });
    return NextResponse.redirect(url);
  } catch (error) {
    return driveApiError(error, "Starting Google Drive authorization failed");
  }
}
