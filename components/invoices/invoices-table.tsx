"use client";

import { Pencil, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { DeleteInvoiceButton } from "@/components/invoices/delete-invoice-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR } from "@/lib/gst/money";
import type { InvoiceSummary } from "@/lib/invoices/serialize";
import { parseNumericInput, sanitizeNumericInput } from "@/lib/utils";

export function InvoicesTable({
  items,
  canDelete,
}: {
  items: InvoiceSummary[];
  canDelete: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false);
  const [pageCountText, setPageCountText] = useState<string>(() =>
    String(Math.min(5, Math.max(1, items.length))),
  );
  const [copiesText, setCopiesText] = useState<string>("1");
  const pageCount = Math.max(1, parseNumericInput(pageCountText) || 1);
  const copiesPerInvoice = Math.max(1, Math.min(20, parseNumericInput(copiesText) || 1));

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = items.length > 0 && items.every((item) => selectedSet.has(item.id));

  function toggleAll(checked: boolean) {
    setSelectedIds(checked ? items.map((item) => item.id) : []);
  }

  function toggleOne(id: string, checked: boolean) {
    setSelectedIds((prev) =>
      checked ? Array.from(new Set([...prev, id])) : prev.filter((item) => item !== id),
    );
  }

  const targetIds = useMemo(() => {
    if (selectedIds.length > 0) {
      return selectedIds;
    }
    const count = Math.max(1, Math.min(items.length, pageCount || 1));
    return items.slice(0, count).map((item) => item.id);
  }, [selectedIds, items, pageCount]);

  const totalPages = targetIds.length * Math.max(1, copiesPerInvoice || 1);

  function launchBatchPrint() {
    if (targetIds.length === 0) {
      return;
    }
    const params = new URLSearchParams({
      ids: targetIds.join(","),
      copies: String(Math.max(1, Math.min(20, copiesPerInvoice || 1))),
      autoprint: "1",
    });
    router.push(`/invoices/print-batch?${params.toString()}`);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">
          {selectedIds.length > 0
            ? `${selectedIds.length} invoice(s) selected`
            : "Select invoices or specify how many pages to print"}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              Clear selection
            </Button>
          )}
          <Button
            type="button"
            variant={batchOpen ? "default" : "outline"}
            size="sm"
            disabled={items.length === 0}
            onClick={() => setBatchOpen((open) => !open)}
          >
            <Printer className="h-4 w-4" />
            Print multiple
          </Button>
        </div>
      </div>

      {batchOpen && items.length > 0 && (
        <div className="flex flex-wrap items-end gap-4 rounded-[18px] border border-border bg-card p-4 shadow-soft">
          {selectedIds.length === 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="batchPageCount">Number of invoices (pages)</Label>
              <Input
                id="batchPageCount"
                type="text"
                inputMode="numeric"
                value={pageCountText}
                onChange={(event) =>
                  setPageCountText(sanitizeNumericInput(event.target.value, false))
                }
                placeholder="1"
                className="w-40"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium">Selected invoices</span>
              <span className="inline-flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm">
                {selectedIds.length} invoice(s)
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="batchCopies">Pages / copies per invoice</Label>
            <Input
              id="batchCopies"
              type="text"
              inputMode="numeric"
              value={copiesText}
              onChange={(event) =>
                setCopiesText(sanitizeNumericInput(event.target.value, false))
              }
              placeholder="1"
              className="w-40"
            />
          </div>

          <Button type="button" onClick={launchBatchPrint} disabled={targetIds.length === 0}>
            <Printer className="h-4 w-4" />
            Print {totalPages} {totalPages === 1 ? "page" : "pages"}
          </Button>
        </div>
      )}

      <div className="overflow-x-auto rounded-[18px] border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left">
            <tr>
              <th className="w-10 p-3">
                <input
                  type="checkbox"
                  aria-label="Select all invoices"
                  checked={allSelected}
                  onChange={(event) => toggleAll(event.target.checked)}
                />
              </th>
              <th className="p-3">Number</th>
              <th className="p-3">Recipient</th>
              <th className="p-3">Date</th>
              <th className="p-3 text-right">Total</th>
              <th className="p-3 text-right">Balance</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((invoice) => (
              <tr key={invoice.id} className="group border-t transition-colors hover:bg-[var(--table-hover)]">
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={`Select invoice ${invoice.invoiceNumber || invoice.id}`}
                    checked={selectedSet.has(invoice.id)}
                    onChange={(event) => toggleOne(invoice.id, event.target.checked)}
                  />
                </td>
                <td className="p-3 font-medium">
                  <Link
                    href={
                      invoice.status === "DRAFT"
                        ? `/invoices/${invoice.id}/edit`
                        : `/invoices/${invoice.id}/print`
                    }
                    className="underline-offset-4 hover:text-heading hover:underline"
                  >
                    {invoice.invoiceNumber || "Draft"}
                  </Link>
                </td>
                <td className="p-3">{invoice.recipientName}</td>
                <td className="p-3">{invoice.invoiceDate}</td>
                <td className="p-3 text-right">{formatINR(invoice.grandTotal)}</td>
                <td className="p-3 text-right">{formatINR(invoice.balanceDue)}</td>
                <td className="p-3 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/invoices/${invoice.id}/print`}>
                        <Printer className="h-3.5 w-3.5" />
                        <span>Print</span>
                      </Link>
                    </Button>
                    {invoice.status === "DRAFT" && (
                      <Button asChild variant="secondary" size="sm">
                        <Link href={`/invoices/${invoice.id}/edit`}>
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </Link>
                      </Button>
                    )}
                    {canDelete && (
                      <DeleteInvoiceButton
                        invoiceId={invoice.id}
                        invoiceNumber={invoice.invoiceNumber}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={7} className="p-6 text-center text-muted-foreground">
                  No invoices match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
