import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { getDriveConnectionStatus } from "@/lib/drive/oauth";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    return NextResponse.json(await getDriveConnectionStatus(ctx.tenantId));
  } catch (error) {
    return apiError(error, "Loading Google Drive status failed");
  }
}
