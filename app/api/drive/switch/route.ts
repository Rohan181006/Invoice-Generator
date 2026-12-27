import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/handler";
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
    return apiError(error, "Starting Google Drive account switch failed");
  }
}
