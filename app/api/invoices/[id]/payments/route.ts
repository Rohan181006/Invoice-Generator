import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import { paymentInputSchema } from "@/schemas/payment";
import { getInvoice } from "@/services/invoice.service";
import { getInvoiceDocument } from "@/services/invoice.service";
import { recordBatchPayment } from "@/services/payment.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const ctx = await getTenantContext();
    const { id } = await params;
    const invoice = await getInvoice(ctx, id);
    return NextResponse.json({ payments: invoice.payments });
  } catch (error) {
    return apiError(error, "Listing payments failed");
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "ADMIN");

    const parsed = paymentInputSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const { id } = await params;
    const sourceInvoice = await getInvoiceDocument(ctx, id);
    await recordBatchPayment(ctx, {
      recipientId: sourceInvoice.recipientId.toString(),
      invoiceIds: [id],
      amountReceivedRupees: parsed.data.amountRupees,
      paidAt: parsed.data.paidAt,
      mode: parsed.data.mode,
      reference: parsed.data.reference,
      note: parsed.data.note,
      requestId: parsed.data.requestId ?? randomUUID(),
    });
    const invoice = await getInvoice(ctx, id);
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return apiError(error, "Recording payment failed");
  }
}
