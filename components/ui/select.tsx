"use client";

import { Check, ChevronDown } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
  leading?: React.ReactNode;
};

export function Select({
  id,
  value,
  onValueChange,
  options,
  selectedOption,
  placeholder = "Select an option",
  disabled = false,
  className,
  renderSelected,
  search,
}: {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  selectedOption?: SelectOption;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  renderSelected?: (option: SelectOption | undefined) => React.ReactNode;
  search?: { value: string; onChange: (value: string) => void };
}) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const selected = selectedOption ?? options.find((opt) => opt.value === value);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 rounded-[8px] border border-input bg-card px-3.5 py-2 text-left text-sm transition-all duration-150 focus-visible:outline-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
          open && "border-[1.5px] border-ring shadow-glow",
          className,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          {renderSelected ? (
            renderSelected(selected)
          ) : selected ? (
            <>
              {selected.leading}
              <span className="min-w-0">
                <span className="block truncate font-semibold text-heading">{selected.label}</span>
                {selected.description && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {selected.description}
                  </span>
                )}
              </span>
            </>
          ) : (
            <span className="text-placeholder">{placeholder}</span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-72 overflow-y-auto rounded-[12px] border border-border bg-card p-1.5 shadow-popover">
          {search && (
            <input
              type="search"
              aria-label="Search recipients"
              placeholder="Search name, email or GSTIN"
              className="sticky top-0 z-10 mb-1 w-full rounded-[10px] border border-input bg-card p-2 text-sm"
              value={search.value}
              onChange={(event) => search.onChange(event.target.value)}
            />
          )}
          <div role="listbox">
            {options.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-muted-foreground">
                No options available
              </div>
            ) : (
              options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onValueChange(option.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left text-sm transition-colors",
                      active ? "bg-muted font-medium" : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      {option.leading}
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-heading">
                          {option.label}
                        </span>
                        {option.description && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {option.description}
                          </span>
                        )}
                      </span>
                    </span>
                    {active && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
