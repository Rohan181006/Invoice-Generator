import { notFound } from "next/navigation";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { verifyPdfRenderToken } from "@/lib/pdf/token";
import { getInvoicePrintModel } from "@/services/invoice-print.service";
import "../../print-route.css";

export const dynamic = "force-dynamic";

export default async function PdfRenderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!token) {
    notFound();
  }

  const ctx = verifyPdfRenderToken(token, id);
  if (!ctx) {
    notFound();
  }

  const model = await getInvoicePrintModel(ctx, id);
  return (
    <div className="invoice-print-root">
      <InvoiceDocument model={model} fileToken={token} />
    </div>
  );
}
