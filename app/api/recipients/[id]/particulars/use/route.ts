import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recordParticularUsage } from "@/services/recipient-particular.service";

const usageSchema = z.object({ ids: z.array(z.string()).min(1).max(100) });

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = usageSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const updated = await recordParticularUsage(ctx, id, parsed.data.ids);
    return NextResponse.json({ updated });
  } catch (error) {
    return apiError(error, "Recording particular usage failed");
  }
}
