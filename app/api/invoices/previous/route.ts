import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { getPreviousParticulars } from "@/services/invoice.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    const recipientId = request.nextUrl.searchParams.get("recipientId") ?? "";
    if (!recipientId) {
      return NextResponse.json({ error: "recipientId is required" }, { status: 400 });
    }
    const excludeInvoiceId = request.nextUrl.searchParams.get("excludeInvoiceId") ?? undefined;
    const result = await getPreviousParticulars(ctx, recipientId, excludeInvoiceId);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error, "Loading previous particulars failed");
  }
}
