import { NextResponse } from "next/server";
import { driveApiError } from "@/lib/drive/errors";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { createDriveAuthorizationUrl } from "@/lib/drive/oauth";

export async function POST() {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const url = await createDriveAuthorizationUrl({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      returnTo: "settings",
    });
    return NextResponse.redirect(url);
  } catch (error) {
    return driveApiError(error, "Starting Google Drive account switch failed");
  }
}
