import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { driveApiError } from "@/lib/drive/errors";
import { disconnectDriveForTenant } from "@/lib/drive/oauth";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";

export async function POST() {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    await disconnectDriveForTenant(ctx.tenantId);
    return NextResponse.json({ disconnected: true });
  } catch (error) {
    return driveApiError(error, "Disconnecting Google Drive failed");
  }
}
