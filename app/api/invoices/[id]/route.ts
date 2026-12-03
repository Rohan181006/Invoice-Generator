import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { invoiceFormSchema } from "@/schemas/invoice";
import { deleteInvoice, getInvoice, updateDraft } from "@/services/invoice.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const ctx = await getTenantContext();
    const { id } = await params;
    const invoice = await getInvoice(ctx, id);
    return NextResponse.json({ invoice });
  } catch (error) {
    return apiError(error, "Loading invoice failed");
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = invoiceFormSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const { id } = await params;
    const invoice = await updateDraft(ctx, id, parsed.data);
    return NextResponse.json({ invoice });
  } catch (error) {
    return apiError(error, "Saving invoice draft failed");
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    const { id } = await params;
    await deleteInvoice(ctx, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, "Deleting invoice failed");
  }
}
