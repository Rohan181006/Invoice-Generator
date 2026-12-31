"use client";

import { Button } from "@/components/ui/button";
import { formatINR, rupeesToPaise } from "@/lib/gst/money";

export function CreditPanel({
  availableCreditRupees,
  selectedCount,
  busy,
  canManage,
  onApply,
}: {
  availableCreditRupees: number;
  selectedCount: number;
  busy: boolean;
  canManage: boolean;
  onApply: () => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-heading">Recipient credit</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Available credit: {formatINR(rupeesToPaise(availableCreditRupees))}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!canManage || busy || selectedCount === 0 || availableCreditRupees <= 0}
          onClick={onApply}
        >
          {busy ? "Applying…" : "Apply credit"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Credit applies only after you confirm this action. It never applies automatically.
      </p>
    </section>
  );
}
