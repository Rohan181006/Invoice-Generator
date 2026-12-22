import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { PrintActions } from "@/components/invoices/print-actions";
import { Button } from "@/components/ui/button";
import { ValidationError } from "@/lib/errors";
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
  let model;
  try {
    model = await loadPrintModel(id);
  } catch (error) {
    if (error instanceof ValidationError) {
      return (
        <div className="mx-auto max-w-xl p-8">
          <div className="rounded-[12px] border border-border bg-card p-6 shadow-soft">
            <h1 className="font-heading text-[22px] font-semibold text-heading">
              Printing is blocked
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/settings/company">Open Company settings</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/invoices">Back to invoices</Link>
              </Button>
            </div>
          </div>
        </div>
      );
    }
    throw error;
  }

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
