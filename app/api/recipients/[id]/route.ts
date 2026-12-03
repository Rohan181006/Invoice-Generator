import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { recipientSchema } from "@/schemas/recipient";
import { deleteRecipient, getRecipient, updateRecipient } from "@/services/recipient.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const ctx = await getTenantContext();
    return NextResponse.json({ recipient: await getRecipient(ctx, id) });
  } catch (error) {
    return apiError(error, "Loading recipient failed");
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = recipientSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    return NextResponse.json({ recipient: await updateRecipient(ctx, id, parsed.data) });
  } catch (error) {
    return apiError(error, "Updating recipient failed");
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await assertSameOrigin();
    const { id } = await context.params;
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    await deleteRecipient(ctx, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Deleting recipient failed");
  }
}
