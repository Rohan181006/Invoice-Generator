import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { workspaceParticularSchema } from "@/schemas/particular";
import {
  deleteWorkspaceParticular,
  updateWorkspaceParticular,
} from "@/services/particular.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");
    const { id } = await params;
    const parsed = workspaceParticularSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    return NextResponse.json({
      particular: await updateWorkspaceParticular(ctx, id, parsed.data),
    });
  } catch (error) {
    return apiError(error, "Updating shared particular failed");
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");
    const { id } = await params;
    await deleteWorkspaceParticular(ctx, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Deleting shared particular failed");
  }
}
