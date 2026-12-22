import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import {
  buildRecipientStatisticsExcelBuffer,
  getRecipientStatistics,
} from "@/services/recipient-statistics.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function safeFilename(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, "_") || "recipient";
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const ctx = await getTenantContext();
    const { id } = await params;
    const stats = await getRecipientStatistics(ctx, id);
    const bytes = await buildRecipientStatisticsExcelBuffer(stats);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeFilename(stats.recipientName)}-invoices.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error, "Exporting recipient invoices failed");
  }
}
