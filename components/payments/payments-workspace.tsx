"use client";

import { useMemo, useRef, useState } from "react";
import { AllocationPreview } from "@/components/payments/allocation-preview";
import { CreditPanel } from "@/components/payments/credit-panel";
import { InvoiceSelectionTable } from "@/components/payments/invoice-selection-table";
import { ReceiptForm, type ReceiptFormValues } from "@/components/payments/receipt-form";
import { ReceiptHistory } from "@/components/payments/receipt-history";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR, rupeesToPaise } from "@/lib/gst/money";
import { allocateOldestFirst } from "@/lib/payments/allocation";
import type { PaymentsOverview, PaymentPageData } from "@/services/payment.service";

function newRequestId(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

const defaultFormValues = (): ReceiptFormValues => ({
  amountReceivedRupees: 0,
  paidAt: new Date().toISOString().slice(0, 10),
  mode: "UPI",
  reference: "",
  note: "",
});

function statusLabel(status: PaymentsOverview["recipients"][number]["status"]): string {
  if (status === "NO_INVOICES") return "No invoices";
  return status[0] + status.slice(1).toLowerCase();
}

export function PaymentsWorkspace({
  initialRecipientId,
  initialData,
  initialOverview,
  canManage,
}: {
  initialRecipientId: string;
  initialData: PaymentPageData | null;
  initialOverview: PaymentsOverview;
  canManage: boolean;
}) {
  const [overview, setOverview] = useState(initialOverview);
  const [recipientId, setRecipientId] = useState(initialRecipientId);
  const [data, setData] = useState<PaymentPageData | null>(initialData);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [form, setForm] = useState<ReceiptFormValues>(defaultFormValues);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [paymentOpen, setPaymentOpen] = useState(false);
  const pendingReceipt = useRef<{ key: string; id: string } | null>(null);
  const pendingCredit = useRef<{ key: string; id: string } | null>(null);
  const recipientLoadSequence = useRef(0);

  const visibleRecipients = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return overview.recipients.filter((recipient) => {
      const matchesSearch = !term || recipient.recipientName.toLocaleLowerCase().includes(term);
      const matchesStatus = statusFilter === "ALL" || recipient.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [overview.recipients, search, statusFilter]);

  const selectedInvoices = useMemo(
    () => data?.invoices.filter((invoice) => selectedIds.includes(invoice.id)) ?? [],
    [data, selectedIds],
  );
  const preview = useMemo(() => {
    if (!form.amountReceivedRupees || selectedInvoices.length === 0) {
      return { allocations: [], unallocatedCreditRupees: 0 };
    }
    try {
      return allocateOldestFirst(
        selectedInvoices.map((invoice) => ({
          ...invoice,
          invoiceDate: new Date(invoice.invoiceDate),
        })),
        form.amountReceivedRupees,
      );
    } catch {
      return { allocations: [], unallocatedCreditRupees: 0 };
    }
  }, [form.amountReceivedRupees, selectedInvoices]);
  const invoiceNumbers = new Map(data?.invoices.map((invoice) => [invoice.id, invoice.invoiceNumber]) ?? []);
  const previewAllocations = preview.allocations.map((allocation) => ({
    ...allocation,
    invoiceNumber: invoiceNumbers.get(allocation.invoiceId) ?? allocation.invoiceId,
  }));
  const projectedBalances = selectedInvoices.map((invoice) => {
    const applied = preview.allocations.find((allocation) => allocation.invoiceId === invoice.id);
    return {
      invoiceNumber: invoice.invoiceNumber,
      balanceRupees: Math.max(0, invoice.balanceDueRupees - (applied?.amountRupees ?? 0)),
    };
  });

  async function refreshOverview() {
    const response = await fetch("/api/payments/overview", { cache: "no-store" });
    const payload = (await response.json()) as PaymentsOverview & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Could not refresh payment overview");
    setOverview(payload);
  }

  async function loadRecipient(nextRecipientId: string) {
    const requestSequence = ++recipientLoadSequence.current;
    setRecipientId(nextRecipientId);
    setSelectedIds([]);
    setData(null);
    setDetailError("");
    setMessage("");
    setError("");
    if (!nextRecipientId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/payments?recipientId=${encodeURIComponent(nextRecipientId)}`);
      const payload = (await response.json()) as PaymentPageData & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load payment data");
      if (requestSequence !== recipientLoadSequence.current) return;
      setData(payload);
    } catch (cause) {
      if (requestSequence === recipientLoadSequence.current) {
        setDetailError(cause instanceof Error ? cause.message : "Could not load payment data");
      }
    } finally {
      if (requestSequence === recipientLoadSequence.current) setBusy(false);
    }
  }

  async function toggleRecipient(nextRecipientId: string) {
    if (recipientId === nextRecipientId) {
      recipientLoadSequence.current += 1;
      setRecipientId("");
      setData(null);
      setDetailError("");
      setSelectedIds([]);
      return;
    }
    await loadRecipient(nextRecipientId);
  }

  function toggleInvoice(invoiceId: string) {
    setSelectedIds((current) =>
      current.includes(invoiceId)
        ? current.filter((selectedId) => selectedId !== invoiceId)
        : [...current, invoiceId],
    );
  }

  function openPaymentPanel() {
    if (!data) return;
    setSelectedIds(data.invoices.filter((invoice) => invoice.balanceDueRupees > 0).map((invoice) => invoice.id));
    setForm(defaultFormValues());
    setError("");
    setMessage("");
    setPaymentOpen(true);
  }

  async function postJson(url: string, payload: unknown) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Payment request failed");
  }

  async function recordReceipt() {
    if (!canManage || !recipientId || selectedIds.length === 0) return;
    setBusy(true);
    setError("");
    setMessage("");
    const payload = {
      recipientId,
      invoiceIds: selectedIds,
      ...form,
    };
    const key = JSON.stringify(payload);
    if (pendingReceipt.current?.key !== key) {
      pendingReceipt.current = { key, id: newRequestId() };
    }
    try {
      await postJson("/api/payments", {
        ...payload,
        requestId: pendingReceipt.current.id,
      });
      pendingReceipt.current = null;
      setForm((current) => ({ ...current, amountReceivedRupees: 0, reference: "", note: "" }));
      setPaymentOpen(false);
      setMessage("Payment recorded");
      try {
        await Promise.all([loadRecipient(recipientId), refreshOverview()]);
      } catch {
        setMessage("Payment recorded. Reload to refresh totals.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment request failed");
    } finally {
      setBusy(false);
    }
  }

  async function applyCredit() {
    if (!canManage || !recipientId || selectedIds.length === 0 || !data) return;
    setBusy(true);
    setError("");
    setMessage("");
    const payload = { recipientId, invoiceIds: selectedIds };
    const key = JSON.stringify(payload);
    if (pendingCredit.current?.key !== key) {
      pendingCredit.current = { key, id: newRequestId() };
    }
    try {
      await postJson("/api/payments/apply-credit", {
        ...payload,
        requestId: pendingCredit.current.id,
      });
      pendingCredit.current = null;
      setMessage("Recipient credit applied");
      try {
        await Promise.all([loadRecipient(recipientId), refreshOverview()]);
      } catch {
        setMessage("Recipient credit applied. Reload to refresh totals.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Credit request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-label="Payment totals" className="grid gap-3 sm:grid-cols-3">
        {[
          ["Total invoiced", overview.totals.totalInvoicedRupees],
          ["Payments received", overview.totals.receivedRupees],
          ["Outstanding balance", overview.totals.outstandingRupees],
        ].map(([label, amount]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 font-display text-2xl font-bold text-heading">
              {formatINR(rupeesToPaise(Number(amount)))}
            </p>
          </div>
        ))}
      </section>

      <section aria-label="Recipients and payment status" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="space-y-2">
            <Label htmlFor="paymentRecipientSearch">Search recipients</Label>
            <Input
              id="paymentRecipientSearch"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentStatusFilter">Payment status</Label>
            <select
              id="paymentStatusFilter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground"
            >
              <option value="ALL">All recipients</option>
              <option value="PAID">Paid</option>
              <option value="PARTIAL">Partial</option>
              <option value="UNPAID">Unpaid</option>
              <option value="NO_INVOICES">No invoices</option>
            </select>
          </div>
        </div>

        {overview.recipients.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            No recipients yet. Add a recipient to start tracking payments.
          </p>
        ) : visibleRecipients.length === 0 ? (
          <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            No recipients match your filters.
          </p>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {visibleRecipients.map((recipient) => {
              const expanded = recipientId === recipient.recipientId;
              const panelId = `payment-recipient-${recipient.recipientId}`;
              return (
                <section key={recipient.recipientId}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    onClick={() => void toggleRecipient(recipient.recipientId)}
                    className="grid w-full gap-3 px-4 py-4 text-left hover:bg-subtle-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto] sm:items-center sm:px-5"
                  >
                    <span className="font-semibold text-heading">{recipient.recipientName}</span>
                    <span>
                      <span className="block text-xs text-muted-foreground">Invoices</span>
                      <span>{recipient.invoiceCount}</span>
                    </span>
                    <span>
                      <span className="block text-xs text-muted-foreground">Received</span>
                      <span>{formatINR(rupeesToPaise(recipient.receivedRupees))}</span>
                    </span>
                    <span>
                      <span className="block text-xs text-muted-foreground">Balance due</span>
                      <span>{formatINR(rupeesToPaise(recipient.outstandingRupees))}</span>
                    </span>
                    <span className="w-fit rounded-full bg-subtle-surface px-3 py-1 text-xs font-medium text-heading">
                      {statusLabel(recipient.status)}
                    </span>
                  </button>

                  {expanded && (
                    <div id={panelId} className="space-y-5 border-t border-border bg-subtle-surface p-4 sm:p-5">
                      {busy && !data ? (
                        <p role="status">Loading recipient payments…</p>
                      ) : detailError ? (
                        <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">
                          {detailError}
                        </p>
                      ) : data ? (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h2 className="font-display text-xl font-bold text-heading">
                                {recipient.recipientName}
                              </h2>
                              <p className="text-sm text-muted-foreground">
                                {recipient.invoiceCount} finalized invoices · {formatINR(rupeesToPaise(recipient.outstandingRupees))} outstanding
                              </p>
                            </div>
                            {canManage && recipient.invoiceCount > 0 && (
                              <Button type="button" onClick={openPaymentPanel}>Record payment</Button>
                            )}
                          </div>
                          {data.invoices.length > 0 ? (
                            <InvoiceSelectionTable
                              invoices={data.invoices}
                              selectedIds={selectedIds}
                              onToggle={toggleInvoice}
                            />
                          ) : (
                            <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
                              No finalized invoices for this recipient.
                            </p>
                          )}
                          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                            <CreditPanel
                              availableCreditRupees={data.availableCreditRupees}
                              selectedCount={selectedIds.length}
                              busy={busy}
                              canManage={canManage}
                              onApply={() => void applyCredit()}
                            />
                            <ReceiptHistory receipts={data.receipts} />
                          </div>
                        </>
                      ) : null}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </section>

      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-status-paid/30 p-3 text-sm text-status-paid">{message}</p>}

      <Dialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        overlayClassName="items-end p-0 sm:items-stretch sm:justify-end sm:p-0"
        className="max-h-[92dvh] max-w-none rounded-t-2xl p-0 sm:h-full sm:max-h-none sm:w-[min(36rem,100vw)] sm:rounded-none"
      >
        <div className="space-y-5 p-5 sm:p-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-heading">Record payment</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Apply receipt to oldest outstanding invoices first.
            </p>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
            <ReceiptForm
              values={form}
              busy={busy}
              disabled={!canManage || selectedIds.length === 0}
              onChange={setForm}
              onSubmit={() => void recordReceipt()}
            />
            <AllocationPreview
              allocations={previewAllocations}
              creditRupees={preview.unallocatedCreditRupees}
              projectedBalances={projectedBalances}
            />
          </div>
        </div>
      </Dialog>
    </div>
  );
}
