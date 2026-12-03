"use client";

import { Calendar as CalendarIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const LazyCalendar = dynamic(
  () => import("@/components/ui/calendar").then((m) => m.Calendar),
  { ssr: false },
);

type DatePickerInputProps = {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (isoDate: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  align?: "left" | "right";
  disabled?: boolean;
  className?: string;
};

export function DatePickerInput({
  id,
  name,
  value,
  defaultValue = "",
  onChange,
  placeholder = "Select date",
  allowClear = true,
  align = "left",
  disabled = false,
  className,
}: DatePickerInputProps) {
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const isControlled = value !== undefined;
  const currentValue = isControlled ? value : internalValue;

  function commitValue(next: string) {
    if (!isControlled) {
      setInternalValue(next);
    }
    onChange?.(next);
    setOpen(false);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={currentValue} />}
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (!disabled) {
            setOpen(nextOpen);
          }
        }}
        align={align}
        trigger={
          <button
            id={id}
            type="button"
            disabled={disabled}
            onClick={() => setOpen((prev) => !prev)}
            className={cn(
              "flex h-12 w-full items-center justify-between rounded-[12px] border border-input bg-card px-4 text-left text-sm transition-all duration-150 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
              open && "border-[1.5px] border-ring shadow-glow",
              className,
            )}
          >
            <span className={currentValue ? "text-foreground" : "text-placeholder"}>
              {currentValue || placeholder}
            </span>
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        }
      >
        {open && (
          <LazyCalendar
            value={currentValue}
            onReset={() =>
              commitValue(allowClear ? "" : new Date().toISOString().slice(0, 10))
            }
            onApply={(iso) => commitValue(iso)}
          />
        )}
      </Popover>
    </>
  );
}
