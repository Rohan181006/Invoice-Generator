"use client";

import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export function Dialog({
  open,
  onOpenChange,
  children,
  className,
  overlayClassName,
  portal = true,
  hideClose = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
  overlayClassName?: string;
  portal?: boolean;
  hideClose?: boolean;
}) {
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  if (!open) {
    return null;
  }

  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      onClick={() => onOpenChange(false)}
      className={cn(
        "no-print fixed inset-0 z-[100] flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-[2px]",
        overlayClassName,
      )}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className={cn(
          "relative max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-[12px] border border-border bg-card p-6 text-card-foreground shadow-popover",
          className,
        )}
      >
        {!hideClose && (
          <button
            type="button"
            aria-label="Close dialog"
            onClick={() => onOpenChange(false)}
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        {children}
      </div>
    </div>
  );

  if (portal && typeof document !== "undefined") {
    return createPortal(dialog, document.body);
  }

  return dialog;
}
