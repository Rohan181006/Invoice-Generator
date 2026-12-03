import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recipientParticularSchema } from "@/schemas/recipient-particular";
import {
  createParticular,
  listParticulars,
} from "@/services/recipient-particular.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    const items = await listParticulars(
      ctx,
      id,
      request.nextUrl.searchParams.get("search") ?? undefined,
    );
    return NextResponse.json({ items });
  } catch (error) {
    return apiError(error, "Listing saved particulars failed");
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = recipientParticularSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const particular = await createParticular(ctx, id, parsed.data);
    return NextResponse.json({ particular }, { status: 201 });
  } catch (error) {
    return apiError(error, "Creating saved particular failed");
  }
}
