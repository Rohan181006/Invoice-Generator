import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { objectIdSchema } from "@/schemas/common";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recordWorkspaceParticularUsage } from "@/services/particular.service";

const useSchema = z.object({ ids: z.array(objectIdSchema).max(100) });

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");
    const parsed = useSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const updated = await recordWorkspaceParticularUsage(ctx, parsed.data.ids);
    return NextResponse.json({ updated });
  } catch (error) {
    return apiError(error, "Recording particular usage failed");
  }
}
