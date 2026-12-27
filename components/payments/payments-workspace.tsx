"use client";

import { useMemo, useState } from "react";
import { useRef } from "react";
import { AllocationPreview } from "@/components/payments/allocation-preview";
import { CreditPanel } from "@/components/payments/credit-panel";
import { InvoiceSelectionTable } from "@/components/payments/invoice-selection-table";
import { ReceiptForm, type ReceiptFormValues } from "@/components/payments/receipt-form";
import { ReceiptHistory } from "@/components/payments/receipt-history";
import { RecipientSelector } from "@/components/payments/recipient-selector";
import { allocateOldestFirst } from "@/lib/payments/allocation";
import type { RecipientDetail } from "@/lib/recipients/serialize";
import type { PaymentPageData } from "@/services/payment.service";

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
  recipients,
  initialRecipientId,
  initialData,
  canManage,
}: {
  recipients: RecipientDetail[];
  initialRecipientId: string;
  initialData: PaymentPageData | null;
  canManage: boolean;
}) {
  const [recipientId, setRecipientId] = useState(initialRecipientId);
  const [data, setData] = useState<PaymentPageData | null>(initialData);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [form, setForm] = useState<ReceiptFormValues>(defaultFormValues);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pendingReceipt = useRef<{ key: string; id: string } | null>(null);
  const pendingCredit = useRef<{ key: string; id: string } | null>(null);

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

  async function loadRecipient(nextRecipientId: string) {
    setRecipientId(nextRecipientId);
    setSelectedIds([]);
    setData(null);
    setMessage("");
    setError("");
    if (!nextRecipientId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/payments?recipientId=${encodeURIComponent(nextRecipientId)}`);
      const payload = (await response.json()) as PaymentPageData & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not load payment data");
      setData(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load payment data");
    } finally {
      setBusy(false);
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
      await loadRecipient(recipientId);
      setMessage("Payment recorded");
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
      await loadRecipient(recipientId);
      setMessage("Recipient credit applied");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Credit request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-4 shadow-soft sm:p-5">
        <RecipientSelector recipients={recipients} value={recipientId} onChange={(value) => void loadRecipient(value)} />
        {!recipientId && (
          <p className="mt-3 text-sm text-muted-foreground">
            Choose a recipient to review invoices, record a receipt, or apply available credit.
          </p>
        )}
      </section>

      {data && (
        <>
          <section className="space-y-3">
            <div>
              <h2 className="font-display text-xl font-bold text-heading">Select invoices</h2>
              <p className="text-sm text-muted-foreground">
                Payments allocate to oldest selected invoice first.
              </p>
            </div>
            <InvoiceSelectionTable
              invoices={data.invoices}
              selectedIds={selectedIds}
              onToggle={toggleInvoice}
            />
          </section>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
            <ReceiptForm
              values={form}
              busy={busy}
              disabled={!canManage || !recipientId || selectedIds.length === 0}
              onChange={setForm}
              onSubmit={() => void recordReceipt()}
            />
            <AllocationPreview
              allocations={previewAllocations}
              creditRupees={preview.unallocatedCreditRupees}
            />
          </div>

          <CreditPanel
            availableCreditRupees={data.availableCreditRupees}
            selectedCount={selectedIds.length}
            busy={busy}
            canManage={canManage}
            onApply={() => void applyCredit()}
          />
          <ReceiptHistory receipts={data.receipts} />
        </>
      )}

      {busy && !data && recipientId && (
        <p role="status" className="text-sm text-muted-foreground">Loading recipient payments…</p>
      )}
      {error && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
      {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
