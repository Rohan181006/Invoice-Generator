import Link from "next/link";
import { BatchPrintActions } from "@/components/invoices/batch-print-actions";
import { InvoiceDocument } from "@/components/invoices/invoice-document";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { getInvoicePrintModel, type InvoicePrintModel } from "@/services/invoice-print.service";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function BatchPrintInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const ctx = await getTenantContext();

  const uniqueIds = Array.from(
    new Set(
      first(params.ids)
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ).slice(0, 100);
  const copies = Math.min(20, Math.max(1, Number(first(params.copies) || 1) || 1));
  const autoPrint = first(params.autoprint) === "1";

  const loaded = await Promise.all(
    uniqueIds.map(async (id): Promise<InvoicePrintModel | null> => {
      try {
        return await getInvoicePrintModel(ctx, id);
      } catch {
        return null;
      }
    }),
  );
  const models = loaded.filter((model): model is InvoicePrintModel => model !== null);
  const pages = models.flatMap((model) =>
    Array.from({ length: copies }, (_, copyIndex) => ({
      key: `${model.id}-${copyIndex}`,
      model,
    })),
  );

  return (
    <div className="space-y-6 p-4 print:space-y-0 print:p-0">
      <BatchPrintActions totalPages={pages.length} autoPrint={autoPrint} />
      {pages.length === 0 ? (
        <div className="rounded-md border p-8 text-center">
          <p className="text-muted-foreground">No invoices selected for printing.</p>
          <Button asChild className="mt-4" variant="outline">
            <Link href="/invoices">Back to invoices</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-8 print:space-y-0">
          {pages.map((entry) => (
            <div key={entry.key} className="batch-print-item">
              <InvoiceDocument model={entry.model} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
