"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Hash } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type SetupState = {
  completed: boolean;
  financialYear: string;
  prefix: string;
  lastInvoiceNumber: number;
  nextSequence: number;
  previewNumber: string;
  previewLabel: string;
};

export function InvoiceNumberSetupDialog({
  pending,
  isOwner,
}: {
  pending: boolean;
  isOwner: boolean;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState("0");
  const [error, setError] = useState("");

  const query = useQuery({
    queryKey: ["invoice-number-setup"],
    enabled: pending && isOwner,
    queryFn: async (): Promise<SetupState> => {
      const response = await fetch("/api/company/invoice-number-setup");
      const payload = (await response.json()) as { setup?: SetupState; error?: string };
      if (!response.ok || !payload.setup) {
        throw new Error(payload.error ?? "Could not load invoice numbering setup");
      }
      return payload.setup;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (lastInvoiceNumber: number): Promise<SetupState> => {
      const response = await fetch("/api/company/invoice-number-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lastInvoiceNumber }),
      });
      const payload = (await response.json()) as {
        setup?: SetupState;
        error?: string;
      };
      if (!response.ok || !payload.setup) {
        throw new Error(payload.error ?? "Could not save invoice numbering setup");
      }
      return payload.setup;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invoice-number-setup"] });
      window.location.reload();
    },
    onError: (mutationError: Error) => setError(mutationError.message),
  });

  if (!pending || !isOwner) {
    return null;
  }

  const setup = query.data;
  const parsed = /^\d+$/.test(value.trim()) ? Number.parseInt(value.trim(), 10) : NaN;
  const nextSequenceLabel =
    setup && Number.isFinite(parsed) && parsed >= 0
      ? `${parsed + 1} | ${setup.financialYear}`
      : "";

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError("Enter a whole number of 0 or more.");
      return;
    }
    saveMutation.mutate(parsed);
  }

  return (
    <Dialog
      open
      hideClose
      onOpenChange={() => undefined}
      className="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-primary-soft text-primary-soft-foreground">
            <Hash className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
              Set your invoice numbering
            </h2>
            <p className="mt-1 text-sm leading-[22px] text-muted-foreground">
              Tell us the last invoice number you issued. Enter 0 if this is your first invoice.
            </p>
          </div>
        </div>

        {query.isError && (
          <FieldError
            message={
              query.error instanceof Error
                ? query.error.message
                : "Could not load invoice numbering setup"
            }
          />
        )}

        <div className="space-y-1.5">
          <Label htmlFor="lastInvoiceNumber">Last invoice number</Label>
          <Input
            id="lastInvoiceNumber"
            inputMode="numeric"
            autoFocus
            value={value}
            onChange={(event) => {
              const clean = event.target.value.replace(/[^\d]/g, "");
              setValue(clean);
              setError("");
            }}
            aria-invalid={Boolean(error)}
          />
          <p className="text-xs text-muted-foreground">You can enter 0.</p>
        </div>

        <div className="rounded-[12px] border border-border bg-panel px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Next invoice number
          </p>
          <p className="mt-1 font-data text-lg font-semibold text-heading">
            {nextSequenceLabel || "—"}
          </p>
          {setup && Number.isFinite(parsed) && parsed >= 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Full format:{" "}
              {`${setup.prefix}/${setup.financialYear}/${String(parsed + 1).padStart(4, "0")}`}
            </p>
          )}
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end">
          <Button type="submit" disabled={saveMutation.isPending || !setup}>
            {saveMutation.isPending ? "Saving..." : "Save numbering"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
