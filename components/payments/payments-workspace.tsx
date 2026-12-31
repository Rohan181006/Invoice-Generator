"use client";

import { useMemo, useRef, useState } from "react";
import { AllocationPreview } from "@/components/payments/allocation-preview";
import { CreditPanel } from "@/components/payments/credit-panel";
import { InvoiceSelectionTable } from "@/components/payments/invoice-selection-table";
import { ReceiptForm, type ReceiptFormValues } from "@/components/payments/receipt-form";
import { ReceiptHistory } from "@/components/payments/receipt-history";
import { Button } from "@/components/ui/button";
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
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialData?.invoices
      .filter((invoice) => invoice.balanceDueRupees > 0)
      .map((invoice) => invoice.id) ?? [],
  );
  const [form, setForm] = useState<ReceiptFormValues>(defaultFormValues);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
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
  const selectedRecipient = overview.recipients.find((recipient) => recipient.recipientId === recipientId);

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
      paidRupees: invoice.amountPaidRupees + (applied?.amountRupees ?? 0),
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
      setSelectedIds(
        payload.invoices
          .filter((invoice) => invoice.balanceDueRupees > 0)
          .map((invoice) => invoice.id),
      );
    } catch (cause) {
      if (requestSequence === recipientLoadSequence.current) {
        setDetailError(cause instanceof Error ? cause.message : "Could not load payment data");
      }
    } finally {
      if (requestSequence === recipientLoadSequence.current) setBusy(false);
    }
  }

  function toggleInvoice(invoiceId: string) {
    setSelectedIds((current) =>
      current.includes(invoiceId)
        ? current.filter((selectedId) => selectedId !== invoiceId)
        : [...current, invoiceId],
    );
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
    <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="space-y-4 rounded-xl border border-border bg-card p-4">
        <div className="space-y-2">
          <Label htmlFor="paymentRecipient">Recipient</Label>
          <select
            id="paymentRecipient"
            value={recipientId}
            disabled={overview.recipients.length === 0}
            onChange={(event) => void loadRecipient(event.target.value)}
            className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Select recipient</option>
            {visibleRecipients.map((recipient) => (
              <option key={recipient.recipientId} value={recipient.recipientId}>
              {recipient.recipientName}
            </option>
          ))}
          </select>
          <details className="group pt-1">
            <summary className="cursor-pointer rounded-sm text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Search and filter recipients
            </summary>
            <div className="mt-3 space-y-3">
              <div className="space-y-2">
                <Label htmlFor="paymentRecipientSearch">Search recipients</Label>
                <Input
                  id="paymentRecipientSearch"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Recipient name"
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
          </details>
          {overview.recipients.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No recipients yet. Add a recipient to start tracking payments.
            </p>
          ) : visibleRecipients.length === 0 ? (
            <p role="status" className="text-sm text-muted-foreground">
              No recipients match your filters.
            </p>
          ) : null}
        </div>

        {selectedRecipient && (
          <section className="rounded-lg bg-subtle-surface p-3" aria-label="Selected recipient balance">
            <p className="text-xs font-medium text-muted-foreground">Outstanding balance</p>
            <p className="mt-1 font-display text-2xl font-bold text-heading">
              {formatINR(rupeesToPaise(selectedRecipient.outstandingRupees))}
            </p>
            {data && (
              <p className="mt-2 rounded-full bg-status-paid-bg px-2.5 py-1 text-xs font-semibold text-status-paid">
                Available credit: {formatINR(rupeesToPaise(data.availableCreditRupees))}
              </p>
            )}
          </section>
        )}
      </aside>

      <main className="min-w-0 space-y-5">
        {!recipientId ? (
          <section className="flex min-h-64 flex-col justify-center px-2">
            <h2 className="font-display text-xl font-bold text-heading">No recipient selected</h2>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">
              Choose a recipient to view outstanding invoices and payment history.
            </p>
          </section>
        ) : busy && !data ? (
          <p role="status" className="rounded-xl border border-border bg-card p-5">
            Loading recipient payments…
          </p>
        ) : detailError ? (
          <p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">
            {detailError}
          </p>
        ) : data ? (
          <>
            <section aria-labelledby="outstanding-invoices-heading" className="space-y-3">
              <h2 id="outstanding-invoices-heading" className="font-display text-lg font-bold text-heading">
                Outstanding invoices
              </h2>
              <InvoiceSelectionTable
                invoices={data.invoices}
                selectedIds={selectedIds}
                onToggle={toggleInvoice}
              />
              {selectedIds.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {selectedIds.length} invoice{selectedIds.length === 1 ? "" : "s"} selected.
                  Oldest selected invoice receives payment first.
                </p>
              )}
            </section>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.9fr)]">
              <div className="order-3 space-y-4 xl:order-1">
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
              <div className="order-2 space-y-4 xl:order-2">
                <ReceiptHistory receipts={data.receipts} />
                <CreditPanel
                  availableCreditRupees={data.availableCreditRupees}
                  selectedCount={selectedIds.length}
                  busy={busy}
                  canManage={canManage}
                  onApply={() => void applyCredit()}
                />
              </div>
            </div>
          </>
        ) : null}

        {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-status-paid/30 p-3 text-sm text-status-paid">{message}</p>}
      </main>
    </div>
  );
}
