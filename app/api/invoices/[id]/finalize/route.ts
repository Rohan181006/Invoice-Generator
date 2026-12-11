import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { invoiceFinalizationSchema } from "@/schemas/invoice";
import { finalizeInvoice } from "@/services/invoice-lifecycle.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");
    const { id } = await params;
    const parsed = invoiceFinalizationSchema.safeParse(request.body ? await readJsonBody(request) : {});
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const invoice = await finalizeInvoice(ctx, id, parsed.data);
    return NextResponse.json({ invoice });
  } catch (error) {
    return apiError(error, "Finalizing invoice failed");
  }
}
