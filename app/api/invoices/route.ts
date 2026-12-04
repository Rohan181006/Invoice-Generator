import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin } from "@/lib/auth/request-security";
import { parsePaginationNumber } from "@/lib/pagination";
import { ServerTimingCollector } from "@/lib/perf/timing";
import { getTenantContext, requireRole } from "@/lib/tenancy/context";
import {
  INVOICE_STATUSES,
  PAYMENT_STATUSES,
  type InvoiceStatus,
  type PaymentStatus,
} from "@/models/invoice.model";
import { invoiceFormSchema } from "@/schemas/invoice";
import { createDraft, listInvoices } from "@/services/invoice.service";

export async function GET(request: NextRequest) {
  const timing = new ServerTimingCollector();
  try {
    const ctx = await timing.measure("auth", () => getTenantContext());
    const params = request.nextUrl.searchParams;
    const rawStatus = params.get("status");
    const status = INVOICE_STATUSES.includes(rawStatus as InvoiceStatus)
      ? (rawStatus as InvoiceStatus)
      : undefined;
    const rawPaymentStatus = params.get("paymentStatus");
    const paymentStatus = PAYMENT_STATUSES.includes(rawPaymentStatus as PaymentStatus)
      ? (rawPaymentStatus as PaymentStatus)
      : undefined;
    const result = await timing.measure("db_list_invoices", () =>
      listInvoices(ctx, {
        search: params.get("search") ?? undefined,
        status,
        paymentStatus,
        recipientId: params.get("recipientId") ?? undefined,
        from: params.get("from") ?? undefined,
        to: params.get("to") ?? undefined,
        page: parsePaginationNumber(params.get("page"), 1),
        pageSize: parsePaginationNumber(params.get("pageSize"), 10),
      }),
    );
    return NextResponse.json(result, {
      headers: { "Server-Timing": timing.toHeaderValue() },
    });
  } catch (error) {
    return apiError(error, "Listing invoices failed");
  }
}

export async function POST(request: NextRequest) {
  try {
    await assertSameOrigin();
    const ctx = await getTenantContext();
    requireRole(ctx, "STAFF");

    const parsed = invoiceFormSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }

    const invoice = await createDraft(ctx, parsed.data);
    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return apiError(error, "Creating invoice draft failed");
  }
}
