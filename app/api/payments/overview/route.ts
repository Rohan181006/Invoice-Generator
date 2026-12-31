import { NextResponse } from "next/server";
import { apiError } from "@/lib/api/handler";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext } from "@/lib/tenancy/context";
import { getPaymentsOverview } from "@/services/payment.service";

export async function GET() {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    return NextResponse.json(await getPaymentsOverview(ctx));
  } catch (error) {
    return apiError(error, "Loading payment overview failed");
  }
}
