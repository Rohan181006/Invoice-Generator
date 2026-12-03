"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

function parseIsoDate(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) {
    return null;
  }
  return new Date(y, m - 1, d);
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function Calendar({
  value,
  onApply,
  onReset,
}: {
  value?: string;
  onApply: (isoDate: string) => void;
  onReset?: () => void;
}) {
  const initialSelected = parseIsoDate(value) ?? new Date();
  const [draftDate, setDraftDate] = useState<string>(value || toIsoDate(initialSelected));
  const [viewYear, setViewYear] = useState<number>(initialSelected.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialSelected.getMonth());

  const cells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const startDate = new Date(viewYear, viewMonth, 1 - startWeekday);
    return Array.from({ length: 42 }, (_, idx) => {
      const date = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + idx);
      return {
        iso: toIsoDate(date),
        day: date.getDate(),
        inMonth: date.getMonth() === viewMonth,
      };
    });
  }, [viewYear, viewMonth]);

  function stepMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  return (
    <div className="w-72 select-none space-y-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => stepMonth(-1)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-medium text-heading">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </div>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => stepMonth(1)}
          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((day) => (
          <div key={day} className="py-1">
            {day}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell) => {
          const selected = cell.iso === draftDate;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => setDraftDate(cell.iso)}
              className={cn(
                "flex h-9 items-center justify-center rounded-[10px] border text-xs transition-all duration-150",
                selected
                  ? "border-coral-fill bg-coral-fill font-semibold text-coral-fill-foreground shadow-soft"
                  : cell.inMonth
                    ? "border-border bg-card text-foreground hover:bg-muted"
                    : "border-transparent bg-transparent text-leaf hover:bg-muted/60",
              )}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          onClick={() => {
            const today = new Date();
            const iso = toIsoDate(today);
            setDraftDate(iso);
            setViewYear(today.getFullYear());
            setViewMonth(today.getMonth());
            onReset?.();
          }}
        >
          Reset
        </Button>
        <Button
          type="button"
          size="sm"
          className="flex-1"
          onClick={() => onApply(draftDate)}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}
