import { NextResponse, type NextRequest } from "next/server";
import { apiError, validationIssues } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { taxBillQuerySchema } from "@/schemas/tax-bill";
import { buildTaxBillExcelBuffer, getMonthlyTaxBill } from "@/services/tax-bill.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, "_") || "tax_bill";
}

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
    const bytes = await buildTaxBillExcelBuffer(report);
    const filename = safeFilename(`Tax_Bill_${report.monthLabel}`);

    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error, "Exporting tax bill Excel failed");
  }
}
