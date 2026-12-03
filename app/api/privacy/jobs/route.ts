import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { getPrivacyDashboardState } from "@/services/privacy.service";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    return NextResponse.json(await getPrivacyDashboardState(ctx));
  } catch (error) {
    return apiError(error, "Loading privacy settings failed");
  }
}
