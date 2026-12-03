import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recipientParticularSchema } from "@/schemas/recipient-particular";
import {
  deleteParticular,
  updateParticular,
} from "@/services/recipient-particular.service";

type RouteContext = { params: Promise<{ id: string; particularId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id, particularId } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = recipientParticularSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const particular = await updateParticular(ctx, id, particularId, parsed.data);
    return NextResponse.json({ particular });
  } catch (error) {
    return apiError(error, "Updating saved particular failed");
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id, particularId } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    await deleteParticular(ctx, id, particularId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Deleting saved particular failed");
  }
}
