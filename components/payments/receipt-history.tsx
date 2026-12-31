"use client";

import { formatINR, rupeesToPaise } from "@/lib/gst/money";
import type { PaymentPageData } from "@/services/payment.service";

export function ReceiptHistory({ receipts }: { receipts: PaymentPageData["receipts"] }) {
  return (
    <section className="space-y-3">
      <h3 className="font-semibold text-heading">Receipt history</h3>
      {receipts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          No receipts recorded for this recipient.
        </p>
      ) : (
        <div className="space-y-3">
          {receipts.map((receipt) => (
            <article key={receipt.id} className="rounded-lg border border-border bg-card p-3 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-heading">{receipt.mode}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(receipt.paidAt).toLocaleDateString("en-IN")}
                    {receipt.reference ? ` · ${receipt.reference}` : ""}
                  </p>
                </div>
                <p className="shrink-0 font-semibold">
                  {formatINR(rupeesToPaise(receipt.amountReceivedRupees))}
                </p>
              </div>
              <div className="mt-3 space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                {receipt.allocations.map((allocation) => (
                  <p key={allocation.invoiceId} className="flex justify-between gap-3">
                    <span>{allocation.invoiceNumber}</span>
                    <span>{formatINR(rupeesToPaise(allocation.amountRupees))} applied</span>
                  </p>
                ))}
                <p className="flex justify-between gap-3 font-medium text-heading">
                  <span>Recipient credit</span>
                  <span>{formatINR(rupeesToPaise(receipt.unallocatedCreditRupees))}</span>
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
