"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_MODES } from "@/schemas/payment";

export type ReceiptFormValues = {
  amountReceivedRupees: number;
  paidAt: string;
  mode: (typeof PAYMENT_MODES)[number];
  reference: string;
  note: string;
};

export function ReceiptForm({
  values,
  busy,
  disabled,
  onChange,
  onSubmit,
}: {
  values: ReceiptFormValues;
  busy: boolean;
  disabled: boolean;
  onChange: (values: ReceiptFormValues) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="font-semibold text-heading">Record receipt</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="paymentAmount">Amount received (₹)</Label>
          <Input
            id="paymentAmount"
            type="number"
            min="0.01"
            step="0.01"
            value={values.amountReceivedRupees || ""}
            onChange={(event) => onChange({ ...values, amountReceivedRupees: Number(event.target.value) })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentDate">Payment date</Label>
          <Input
            id="paymentDate"
            type="date"
            value={values.paidAt}
            onChange={(event) => onChange({ ...values, paidAt: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentMode">Mode</Label>
          <select
            id="paymentMode"
            value={values.mode}
            onChange={(event) => onChange({ ...values, mode: event.target.value as ReceiptFormValues["mode"] })}
            className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground"
          >
            {PAYMENT_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="paymentReference">Reference</Label>
          <Input
            id="paymentReference"
            maxLength={100}
            value={values.reference}
            onChange={(event) => onChange({ ...values, reference: event.target.value })}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="paymentNote">Note</Label>
          <Input
            id="paymentNote"
            maxLength={500}
            value={values.note}
            onChange={(event) => onChange({ ...values, note: event.target.value })}
          />
        </div>
      </div>
      <Button type="button" className="w-full" disabled={busy || disabled} onClick={onSubmit}>
        {busy ? "Recording…" : "Record payment"}
      </Button>
    </div>
  );
}
