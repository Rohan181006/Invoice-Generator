import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { PrintActions } from "@/components/invoices/print-actions";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { getInvoicePrintModel } from "@/services/invoice-print.service";

const loadPrintModel = cache(async (id: string) => {
  const ctx = await getTenantContext();
  return getInvoicePrintModel(ctx, id);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  try {
    const model = await loadPrintModel(id);
    return { title: model.invoiceNumber };
  } catch {
    return { title: "Invoice" };
  }
}

export default async function PrintInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const model = await loadPrintModel(id);

  return (
    <div className="invoice-print-page">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 p-4">
        <Button asChild variant="outline">
          <Link href="/invoices">Back to invoices</Link>
        </Button>
        <PrintActions invoiceId={id} />
      </div>
      <InvoiceDocument model={model} />
    </div>
  );
}
