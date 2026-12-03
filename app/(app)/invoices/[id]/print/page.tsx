import Link from "next/link";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { PrintActions } from "@/components/invoices/print-actions";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { getInvoicePrintModel } from "@/services/invoice-print.service";

export default async function PrintInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getTenantContext();
  const model = await getInvoicePrintModel(ctx, id);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="outline">
          <Link href="/invoices">Back to invoices</Link>
        </Button>
        <PrintActions invoiceId={id} />
      </div>
      <InvoiceDocument model={model} />
    </div>
  );
}
