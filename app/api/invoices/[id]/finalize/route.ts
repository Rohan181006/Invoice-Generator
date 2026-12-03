import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { finalizeInvoice } from "@/services/invoice-lifecycle.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const { id } = await params;
    const invoice = await finalizeInvoice(ctx, id);
    return NextResponse.json({ invoice });
  } catch (error) {
    return apiError(error, "Finalizing invoice failed");
  }
}
