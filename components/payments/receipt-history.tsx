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
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Mode / reference</th>
                <th className="p-3 text-right">Received</th>
                <th className="p-3 text-right">Allocated</th>
                <th className="p-3 text-right">Credit</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((receipt) => (
                <tr key={receipt.id} className="border-t border-border align-top">
                  <td className="p-3">{new Date(receipt.paidAt).toLocaleDateString("en-IN")}</td>
                  <td className="p-3">
                    <div className="font-medium">{receipt.mode}</div>
                    <div className="text-xs text-muted-foreground">{receipt.reference || receipt.note || "—"}</div>
                    {receipt.allocations.map((allocation) => (
                      <div key={allocation.invoiceId} className="mt-2 text-xs text-muted-foreground">
                        {allocation.invoiceNumber}: {formatINR(rupeesToPaise(allocation.amountRupees))}
                      </div>
                    ))}
                  </td>
                  <td className="p-3 text-right">{formatINR(rupeesToPaise(receipt.amountReceivedRupees))}</td>
                  <td className="p-3 text-right">{formatINR(rupeesToPaise(receipt.allocatedRupees))}</td>
                  <td className="p-3 text-right">{formatINR(rupeesToPaise(receipt.unallocatedCreditRupees))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
