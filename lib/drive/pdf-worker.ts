import { Types } from "mongoose";
import { buildPdfRenderUrl } from "@/lib/pdf/origin";
import { renderInvoicePdfFromUrl } from "@/lib/pdf/browser";
import { signPdfRenderToken } from "@/lib/pdf/token";
import { InvoiceModel } from "@/models/invoice.model";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import {
  claimDrivePdfUploadJob,
  invoicePdfVersionKey,
  markDrivePdfRenderFailed,
  releaseDrivePdfUploadLease,
  renewDrivePdfUploadLease,
  uploadInvoicePdfToDrive,
} from "@/lib/drive/invoice-pdfs";
import { getInvoicePrintModel } from "@/services/invoice-print.service";

export type DrivePdfUploadJobInput = {
  jobId: string;
  tenantId: string;
  invoiceId: string;
  versionKey: string;
};

export async function processDrivePdfUploadJob(input: DrivePdfUploadJobInput): Promise<void> {
  const claimed = await claimDrivePdfUploadJob(input);
  if (!claimed) return;
  const renewal = setInterval(() => {
    void renewDrivePdfUploadLease(claimed).catch(() => false);
  }, 30_000);

  try {
    const invoice = await InvoiceModel.findOne({
      _id: new Types.ObjectId(claimed.invoiceId),
      tenantId: claimed.tenantId,
      status: "FINAL",
      isDeleted: { $ne: true },
    })
      .select("updatedAt")
      .lean();
    if (!invoice || invoicePdfVersionKey("FINAL", invoice.updatedAt) !== claimed.versionKey) {
      await InvoicePdfFileModel.updateOne(
        { _id: claimed.jobId, tenantId: claimed.tenantId, lockToken: claimed.lockToken },
        {
          $set: { state: "DELETED", lastError: "" },
          $unset: { lockToken: "", lockExpiresAt: "", connectionId: "", nextAttemptAt: "" },
        },
      );
      return;
    }
    const ctx = {
      tenantId: claimed.tenantId,
      userId: claimed.finalizedBy,
      role: "ADMIN" as const,
    };
    const model = await getInvoicePrintModel(ctx, claimed.invoiceId);
    const token = signPdfRenderToken(ctx, claimed.invoiceId);
    const bytes = await renderInvoicePdfFromUrl(
      buildPdfRenderUrl(claimed.invoiceId, token).toString(),
    );
    await releaseDrivePdfUploadLease(claimed);
    await uploadInvoicePdfToDrive({
      tenantId: claimed.tenantId,
      invoiceId: claimed.invoiceId,
      versionKey: claimed.versionKey,
      filename: `${model.invoiceNumber.replace(/[^a-zA-Z0-9-_]/g, "_") || "invoice"}.pdf`,
      bytes,
    });
  } catch {
    await markDrivePdfRenderFailed(claimed).catch(() => undefined);
    console.error("Drive invoice PDF worker failed", { jobId: claimed.jobId });
  } finally {
    clearInterval(renewal);
  }
}
