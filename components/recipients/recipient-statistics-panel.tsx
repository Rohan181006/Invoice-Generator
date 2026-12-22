import { Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/gst/money";
import type { RecipientStatistics } from "@/services/recipient-statistics.service";

function statusLabel(status: RecipientStatistics["rows"][number]["status"]): string {
  return status === "DRAFT" ? "Draft" : "Finalized";
}

export function RecipientStatisticsPanel({ statistics }: { statistics: RecipientStatistics }) {
  return (
    <section className="space-y-4" aria-labelledby="recipient-statistics-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="recipient-statistics-heading"
            className="font-display text-[22px] font-bold leading-[28px] text-heading"
          >
            Invoice statistics
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Active drafts and finalized invoices. Cancelled invoices are excluded.
          </p>
        </div>
        <Button asChild variant="outline">
          <a href={`/api/recipients/${statistics.recipientId}/export`} download>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export Excel
          </a>
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[12px] border border-border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Active invoices
          </p>
          <p className="mt-2 font-display text-[30px] font-bold leading-[37px] text-heading">
            {statistics.invoiceCount}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {statistics.draftCount} draft · {statistics.finalizedCount} finalized
          </p>
        </div>
        <div className="rounded-[12px] border border-border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Total billed
          </p>
          <p className="mt-2 font-data text-[22px] font-semibold text-heading">
            {formatINR(statistics.grandTotal)}
          </p>
        </div>
        <div className="rounded-[12px] border border-border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Amount paid
          </p>
          <p className="mt-2 font-data text-[22px] font-semibold text-status-paid">
            {formatINR(statistics.amountPaid)}
          </p>
        </div>
        <div className="rounded-[12px] border border-border bg-card p-4 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Amount due
          </p>
          <p className="mt-2 font-data text-[22px] font-semibold text-status-unpaid">
            {formatINR(statistics.amountDue)}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-[12px] border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Invoice</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3 text-right font-semibold">Total</th>
              <th className="px-4 py-3 text-right font-semibold">Paid</th>
              <th className="px-4 py-3 text-right font-semibold">Due</th>
            </tr>
          </thead>
          <tbody>
            {statistics.rows.map((row) => (
              <tr key={row.invoiceId} className="border-t border-border">
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-2 font-medium text-heading">
                    <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    {row.invoiceNumber || "Draft"}
                  </span>
                </td>
                <td className="px-4 py-3">{statusLabel(row.status)}</td>
                <td className="px-4 py-3 font-data text-muted-foreground">{row.invoiceDate}</td>
                <td className="px-4 py-3 text-right font-data">{formatINR(row.grandTotal)}</td>
                <td className="px-4 py-3 text-right font-data">{formatINR(row.amountPaid)}</td>
                <td className="px-4 py-3 text-right font-data font-semibold text-heading">
                  {formatINR(row.amountDue)}
                </td>
              </tr>
            ))}
            {statistics.rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No active invoices for this recipient yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
