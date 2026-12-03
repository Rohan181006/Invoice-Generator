import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { cancelInvoice } from "@/services/invoice-lifecycle.service";

type RouteContext = { params: Promise<{ id: string }> };

const cancelSchema = z.object({
  reason: z.string().trim().min(1, "Reason is required").max(500),
});

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    const parsed = cancelSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const { id } = await params;
    const invoice = await cancelInvoice(ctx, id, parsed.data.reason);
    return NextResponse.json({ invoice });
  } catch (error) {
    return apiError(error, "Cancelling invoice failed");
  }
}
