import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { workspaceParticularSchema } from "@/schemas/particular";
import { createWorkspaceParticular, listWorkspaceParticulars } from "@/services/particular.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    const search = request.nextUrl.searchParams.get("search") ?? undefined;
    return NextResponse.json({ items: await listWorkspaceParticulars(ctx, search) });
  } catch (error) {
    return apiError(error, "Listing shared particulars failed");
  }
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");
    const parsed = workspaceParticularSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const particular = await createWorkspaceParticular(ctx, parsed.data);
    return NextResponse.json({ particular }, { status: 201 });
  } catch (error) {
    return apiError(error, "Creating shared particular failed");
  }
}
