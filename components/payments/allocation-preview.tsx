"use client";

import { formatINR, rupeesToPaise } from "@/lib/gst/money";

export function AllocationPreview({
  allocations,
  creditRupees,
}: {
  allocations: Array<{ invoiceId: string; invoiceNumber: string; amountRupees: number }>;
  creditRupees: number;
}) {
  return (
    <section aria-live="polite" className="rounded-xl border border-border bg-panel p-4">
      <h3 className="font-semibold text-heading">Allocation preview</h3>
      {allocations.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Select invoices and enter an amount to preview.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {allocations.map((allocation) => (
            <li key={allocation.invoiceId} className="flex justify-between gap-4">
              <span>{allocation.invoiceNumber}</span>
              <span className="font-medium">{formatINR(rupeesToPaise(allocation.amountRupees))}</span>
            </li>
          ))}
        </ul>
      )}
      {creditRupees > 0 && (
        <p className="mt-3 rounded-lg bg-warning/10 p-3 text-sm">
          {formatINR(rupeesToPaise(creditRupees))} will remain as recipient credit.
        </p>
      )}
    </section>
  );
}
