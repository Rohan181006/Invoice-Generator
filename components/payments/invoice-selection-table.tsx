"use client";

import { formatINR, rupeesToPaise } from "@/lib/gst/money";
import type { PaymentPageData } from "@/services/payment.service";

export function InvoiceSelectionTable({
  invoices,
  selectedIds,
  onToggle,
}: {
  invoices: PaymentPageData["invoices"];
  selectedIds: string[];
  onToggle: (invoiceId: string) => void;
}) {
  if (invoices.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">
        No finalized invoices with this recipient.
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="p-3">Invoice</th>
              <th className="p-3">Date</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3 text-right">Paid</th>
              <th className="p-3 text-right">Balance</th>
              <th className="w-14 p-3 text-center">Select</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-border">
                <td className="p-3 font-medium">{invoice.invoiceNumber}</td>
                <td className="p-3">{new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}</td>
                <td className="p-3 text-right">{formatINR(rupeesToPaise(invoice.grandTotalRupees))}</td>
                <td className="p-3 text-right">{formatINR(rupeesToPaise(invoice.amountPaidRupees))}</td>
                <td className="p-3 text-right">{formatINR(rupeesToPaise(invoice.balanceDueRupees))}</td>
                <td className="p-3 text-center">
                  <input
                    type="checkbox"
                    aria-label={`Select invoice ${invoice.invoiceNumber}`}
                    checked={selectedIds.includes(invoice.id)}
                    disabled={invoice.balanceDueRupees <= 0}
                    onChange={() => onToggle(invoice.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-border sm:hidden">
          {invoices.map((invoice) => (
            <li key={invoice.id} className="flex items-start gap-3 p-4">
              <input
                className="mt-1"
                type="checkbox"
                aria-label={`Select invoice ${invoice.invoiceNumber}`}
                checked={selectedIds.includes(invoice.id)}
                disabled={invoice.balanceDueRupees <= 0}
                onChange={() => onToggle(invoice.id)}
              />
              <div className="min-w-0 flex-1">
                <span className="font-semibold">{invoice.invoiceNumber}</span>
                <div className="mt-1 text-xs text-muted-foreground">
                  {new Date(invoice.invoiceDate).toLocaleDateString("en-IN")}
                </div>
                <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
                  <span>Total / paid</span>
                  <span>
                    {formatINR(rupeesToPaise(invoice.grandTotalRupees))} /{" "}
                    {formatINR(rupeesToPaise(invoice.amountPaidRupees))}
                  </span>
                </div>
                <div className="mt-1 flex justify-between gap-2 text-sm">
                  <span className="text-muted-foreground">Balance due</span>
                  <span className="font-semibold">{formatINR(rupeesToPaise(invoice.balanceDueRupees))}</span>
                </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
