"use client";

import { formatINR, rupeesToPaise } from "@/lib/gst/money";

export function AllocationPreview({
  allocations,
  creditRupees,
  projectedBalances = [],
}: {
  allocations: Array<{ invoiceId: string; invoiceNumber: string; amountRupees: number }>;
  creditRupees: number;
  projectedBalances?: Array<{ invoiceNumber: string; paidRupees: number; balanceRupees: number }>;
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
      {projectedBalances.length > 0 && (
        <div className="mt-4 border-t border-border pt-3">
          <h4 className="text-xs font-semibold text-muted-foreground">After this receipt</h4>
          <ul className="mt-2 space-y-2 text-sm">
            {projectedBalances.map((balance) => (
              <li key={balance.invoiceNumber} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 gap-y-1">
                <span className="row-span-2 self-center font-medium">{balance.invoiceNumber}</span>
                <span className="text-xs text-muted-foreground">Paid after receipt</span>
                <span className="text-right">{formatINR(rupeesToPaise(balance.paidRupees))}</span>
                <span className="text-xs text-muted-foreground">Balance after receipt</span>
                <span className="text-right">{formatINR(rupeesToPaise(balance.balanceRupees))}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {creditRupees > 0 && (
        <p className="mt-3 rounded-lg bg-warning/10 p-3 text-sm">
          {formatINR(rupeesToPaise(creditRupees))} will remain as recipient credit.
        </p>
      )}
    </section>
  );
}
