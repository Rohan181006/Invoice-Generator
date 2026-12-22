"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { forwardRef, useState, type InputHTMLAttributes } from "react";
import { FieldError } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

export type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  id: string;
  label: string;
  error?: string;
};

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ id, label, error, className, ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const [announced, setAnnounced] = useState<"" | "shown" | "hidden">("");

    function toggleVisibility() {
      setVisible((prev) => {
        const next = !prev;
        setAnnounced(next ? "shown" : "hidden");
        return next;
      });
    }

    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-muted-foreground">
          {label}
        </label>
        <div className="relative flex items-center">
          <Lock
            className="pointer-events-none absolute left-4 h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={ref}
            id={id}
            type={visible ? "text" : "password"}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={cn(
              "h-[52px] w-full rounded-[8px] border border-input bg-[var(--auth-input-bg)] pl-12 pr-12 text-base text-foreground transition-all duration-150 placeholder:text-placeholder focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none sm:h-[56px]",
              error && "border-destructive focus:border-destructive focus:shadow-none",
              className,
            )}
            {...props}
          />
          <button
            type="button"
            onClick={toggleVisibility}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            className="absolute right-3 flex h-11 w-11 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {visible ? (
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Eye className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          <span className="sr-only" aria-live="polite">
            {announced === "shown"
              ? "Password is visible"
              : announced === "hidden"
                ? "Password is hidden"
                : ""}
          </span>
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </div>
    );
  },
);
