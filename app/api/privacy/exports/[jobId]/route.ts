import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api/handler";
import { getTenantContext } from "@/lib/tenancy/context";
import { getExportDownloadForUser } from "@/services/privacy.service";

type RouteContext = { params: Promise<{ jobId: string }> };

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const ctx = await getTenantContext();
    const { jobId } = await params;
    const file = await getExportDownloadForUser(ctx, jobId);
    const safeName = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error, "Downloading privacy export failed");
  }
}
