import { buffer } from "node:stream/consumers";
import { notFound } from "next/navigation";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { ALLOWED_TENANT_FILE_TYPES, getTenantFile, MAX_TENANT_FILE_SIZE } from "@/lib/gridfs/files";
import { verifyPdfRenderToken } from "@/lib/pdf/token";
import type { TenantContext } from "@/lib/tenancy/types";
import { getInvoicePrintModel } from "@/services/invoice-print.service";
import "../../print-route.css";

export const dynamic = "force-dynamic";

async function readInvoiceImage(ctx: TenantContext, fileId: string): Promise<string | undefined> {
  if (!fileId) return;

  try {
    const file = await getTenantFile(ctx, fileId);
    const imageType = ALLOWED_TENANT_FILE_TYPES.find((type) => type === file.contentType);
    if (!imageType || file.length > MAX_TENANT_FILE_SIZE) {
      file.stream.destroy();
      return;
    }
    const bytes = await buffer(file.stream);
    return `data:${imageType};base64,${bytes.toString("base64")}`;
  } catch (error) {
    // Older invoices can reference an image that was removed before assets were retained.
    if (!(error instanceof NotFoundError || error instanceof ValidationError)) throw error;
  }
}

export default async function PdfRenderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  if (typeof token !== "string" || !token) {
    notFound();
  }

  const ctx = verifyPdfRenderToken(token, id);
  if (!ctx) {
    notFound();
  }

  const model = await getInvoicePrintModel(ctx, id);
  const [logo, signature] = await Promise.all([
    readInvoiceImage(ctx, model.issuer.logoFileId),
    model.signatureEnabled ? readInvoiceImage(ctx, model.issuer.signatureFileId) : undefined,
  ]);
  return (
    <div className="invoice-print-root">
      <InvoiceDocument model={model} imageSources={{ logo, signature }} />
    </div>
  );
}
