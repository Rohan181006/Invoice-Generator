import { NextResponse } from "next/server";
import { getTenantContext } from "@/lib/tenancy/context";
import { getDriveConnectionStatus } from "@/lib/drive/oauth";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { driveApiError } from "@/lib/drive/errors";

export async function GET() {
  try {
    const ctx = await getTenantContext();
    const connection = await getDriveConnectionStatus(ctx.tenantId);
    const [pending, failed] = await Promise.all([
      InvoicePdfFileModel.countDocuments({ tenantId: ctx.tenantId, state: "PENDING" }),
      InvoicePdfFileModel.countDocuments({ tenantId: ctx.tenantId, state: "FAILED" }),
    ]);
    return NextResponse.json({ ...connection, uploads: { pending, failed } });
  } catch (error) {
    return driveApiError(error, "Loading Google Drive status failed");
  }
}
