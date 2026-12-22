import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { getRecipientStatistics } from "@/services/recipient-statistics.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const ctx = await getTenantContext();
    const { id } = await params;
    return NextResponse.json({ statistics: await getRecipientStatistics(ctx, id) });
  } catch (error) {
    return apiError(error, "Loading recipient statistics failed");
  }
}
