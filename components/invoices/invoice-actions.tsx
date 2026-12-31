"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatINR } from "@/lib/gst/money";
import type { PaymentSummary } from "@/lib/invoices/serialize";
import { sanitizeNumericInput } from "@/lib/utils";
import type { InvoiceStatus, PaymentStatus } from "@/models/invoice.model";
import { PAYMENT_MODES } from "@/schemas/payment";

type Props = {
  invoiceId: string;
  recipientId: string;
  status: InvoiceStatus;
  paymentStatus: PaymentStatus;
  balanceDue: number;
  payments: PaymentSummary[];
  canManage: boolean;
};

function localDateTimeValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function InvoiceActions({
  invoiceId,
  recipientId,
  status,
  paymentStatus,
  balanceDue,
  payments,
  canManage,
}: Props) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(() => localDateTimeValue(new Date()));
  const [mode, setMode] = useState<string>("UPI");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingPayment = useRef<{ body: string; id: string } | null>(null);

  async function post(path: string, body?: unknown): Promise<boolean> {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/invoices/${invoiceId}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setMessage(data.error ?? "Request failed");
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setMessage("Request failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) {
    return null;
  }

  if (status === "DRAFT") {
    return null;
  }

  if (status === "CANCELLED") {
    return (
      <div className="rounded-md border bg-muted/30 p-4 text-sm">
        This invoice is cancelled. Payment recording is disabled.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-md border bg-muted/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Payments</h2>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge status={paymentStatus} />
              <span className="text-sm text-muted-foreground">
                Balance due: {formatINR(balanceDue)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/payments?recipientId=${encodeURIComponent(recipientId)}`}>
                Open recipient payments
              </Link>
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                const reason = window.prompt("Cancellation reason");
                if (!reason) {
                  return;
                }
                const ok = await post("cancel", { reason });
                if (ok) {
                  setMessage("Invoice cancelled");
                }
              }}
            >
              Cancel invoice
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="paymentAmount">Amount (Rs)</Label>
            <Input
              id="paymentAmount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(event) => setAmount(sanitizeNumericInput(event.target.value, true))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentMode">Mode</Label>
            <select
              id="paymentMode"
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              {PAYMENT_MODES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentDate">Paid at</Label>
            <Input
              id="paymentDate"
              type="datetime-local"
              value={paidAt}
              suppressHydrationWarning
              onChange={(event) => setPaidAt(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="paymentReference">Reference</Label>
            <Input
              id="paymentReference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="paymentNote">Note</Label>
            <Input id="paymentNote" value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
        </div>

        <Button
          disabled={busy || !amount || !paidAt || balanceDue === 0}
          onClick={async () => {
            const date = new Date(paidAt);
            if (!Number.isFinite(date.getTime())) {
              setMessage("Choose a valid payment date and time");
              return;
            }
            const payment = {
              amountRupees: Number(amount),
              paidAt: date.toISOString(),
              mode,
              reference,
              note,
            };
            const body = JSON.stringify(payment);
            if (pendingPayment.current?.body !== body) {
              const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
                byte.toString(16).padStart(2, "0"),
              ).join("");
              pendingPayment.current = { body, id };
            }
            const ok = await post("payments", { ...payment, requestId: pendingPayment.current.id });
            if (ok) {
              pendingPayment.current = null;
              setAmount("");
              setReference("");
              setNote("");
              setMessage("Payment recorded");
            }
          }}
        >
          Record payment
        </Button>
        {message && <p className="text-sm text-muted-foreground">{message}</p>}
      </div>

      {payments.length > 0 && (
        <div className="rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2">Date</th>
                <th className="p-2">Mode</th>
                <th className="p-2">Reference</th>
                <th className="p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id} className="border-t">
                  <td className="p-2">{new Date(payment.paidAt).toLocaleString("en-IN")}</td>
                  <td className="p-2">{payment.mode}</td>
                  <td className="p-2">{payment.reference || "—"}</td>
                  <td className="p-2 text-right">{formatINR(payment.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
