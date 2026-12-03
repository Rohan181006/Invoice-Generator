import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { taxBillQuerySchema } from "@/schemas/tax-bill";
import { getMonthlyTaxBill } from "@/services/tax-bill.service";

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantContext();
    const now = new Date();
    const parsed = taxBillQuerySchema.safeParse({
      month: request.nextUrl.searchParams.get("month") ?? now.getUTCMonth() + 1,
      year: request.nextUrl.searchParams.get("year") ?? now.getUTCFullYear(),
    });
    if (!parsed.success) {
      return NextResponse.json(validationIssues(parsed.error), { status: 400 });
    }
    const report = await getMonthlyTaxBill(ctx, parsed.data);
    return NextResponse.json({ report });
  } catch (error) {
    return apiError(error, "Loading tax bill failed");
  }
}
