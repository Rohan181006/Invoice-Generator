"use client";

import { AlertCircle, Check, CheckCircle2, Loader2, X, type LucideIcon } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { PublicFooter } from "@/components/legal/public-footer";
import { FieldError } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

function ProductLogoMark({ size }: { size: "sm" | "lg" }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-coral-fill text-coral-fill-foreground shadow-soft",
        size === "lg" ? "h-14 w-14" : "h-10 w-10",
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className={cn("fill-current", size === "lg" ? "h-7 w-7" : "h-5 w-5")}
        aria-hidden="true"
      >
        <path d="M12 2L14.5 7.5L12 10L9.5 7.5L12 2ZM12 14L14.5 16.5L12 22L9.5 16.5L12 14ZM2 12L7.5 9.5L10 12L7.5 14.5L2 12ZM14 12L16.5 9.5L22 12L16.5 14.5L14 12Z" />
      </svg>
    </span>
  );
}

const FEATURES = [
  "GST-ready calculations",
  "Saved particulars per client",
  "One-click PDF",
] as const;

export function AuthLayout({
  title,
  subtitle,
  embedded = false,
  children,
}: {
  title: string;
  subtitle: string;
  embedded?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid w-full bg-[var(--auth-right-bg)] text-foreground lg:grid-cols-2",
        embedded ? "min-h-[680px] overflow-hidden rounded-[24px] border border-border" : "min-h-screen",
      )}
    >
      {/* Left column: Juniper-to-Coral diagonal brand panel */}
      <section className="bg-auth-brand-panel hidden items-center px-12 py-10 lg:flex xl:pl-[100px] xl:pr-14">
        <div className="max-w-[480px]">
          <ProductLogoMark size="lg" />
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-candle">
            INVOICE STUDIO
          </p>
          <h2 className="mt-3 text-[40px] font-bold leading-[1.12] tracking-[-0.025em] text-candle xl:text-[44px]">
            Send GST-ready invoices in minutes.
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-candle/85 xl:text-[18px]">
            Create invoices, reuse particulars for each client, and download clean PDFs your clients
            can trust.
          </p>
          <ul className="mt-7 space-y-2.5 text-sm text-candle/85">
            {FEATURES.map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <Check className="h-4 w-4 shrink-0 text-candle" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Right column: centered form */}
      <section className="flex flex-col justify-between bg-[var(--auth-right-bg)]">
        <div className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8">
          <div className="w-full max-w-[480px] lg:max-w-[560px]">
            <div className="flex items-center justify-center gap-3">
              <ProductLogoMark size="sm" />
              <span className="text-[24px] font-semibold tracking-tight text-heading sm:text-[28px]">
                Invoice Studio
              </span>
            </div>

            <div className="mt-4 text-center">
              <h1 className="text-[30px] font-bold leading-tight tracking-tight text-heading sm:text-[36px]">
                {title}
              </h1>
              <p className="mt-1.5 text-[15px] text-muted-foreground sm:text-[17px]">{subtitle}</p>
            </div>

            <div className="mt-6 rounded-[24px] border border-[var(--auth-card-border)] bg-[var(--auth-card-bg)] p-6 shadow-soft sm:p-10">
              {children}
            </div>
          </div>
        </div>
        {!embedded && <PublicFooter compact />}
      </section>
    </div>
  );
}

type AuthTextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  icon: LucideIcon;
  error?: string;
};

export const AuthTextField = forwardRef<HTMLInputElement, AuthTextFieldProps>(
  function AuthTextField({ id, label, icon: Icon, error, className, ...props }, ref) {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-muted-foreground">
          {label}
        </label>
        <div className="relative flex items-center">
          <Icon
            className="pointer-events-none absolute left-4 h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={ref}
            id={id}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={cn(
              "h-[52px] w-full rounded-[14px] border border-input bg-[var(--auth-input-bg)] pl-12 pr-4 text-base text-foreground transition-all duration-150 placeholder:text-placeholder focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none sm:h-[56px]",
              error && "border-destructive focus:border-destructive focus:shadow-none",
              className,
            )}
            {...props}
          />
        </div>
        <FieldError id={`${id}-error`} message={error} />
      </div>
    );
  },
);

export function AuthSubmitButton({
  loading,
  loadingLabel,
  label,
  className,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  loading: boolean;
  loadingLabel: string;
  label: string;
}) {
  return (
    <button
      type="submit"
      disabled={disabled || loading}
      aria-busy={loading}
      className={cn(
        "inline-flex h-[56px] w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-glow disabled:pointer-events-none disabled:opacity-70",
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
      <span aria-live="polite">{loading ? loadingLabel : label}</span>
    </button>
  );
}

export function AuthToast({
  message,
  onDismiss,
  embedded = false,
  variant = "error",
}: {
  message: string | null;
  onDismiss: () => void;
  embedded?: boolean;
  variant?: "error" | "success";
}) {
  if (!message) {
    return null;
  }

  const isSuccess = variant === "success";

  return (
    <div
      role={isSuccess ? "status" : "alert"}
      aria-live={isSuccess ? "polite" : "assertive"}
      className={cn(
        "z-50 flex items-start gap-2.5 rounded-[14px] border border-input border-l-4 bg-[var(--auth-card-bg)] px-4 py-3 text-sm shadow-popover",
        isSuccess
          ? "border-l-leaf text-foreground"
          : "border-l-coral-fill text-destructive",
        embedded ? "mb-4" : "fixed right-5 top-5 max-w-sm",
      )}
    >
      {isSuccess ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="flex-1 font-medium">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={isSuccess ? "Dismiss message" : "Dismiss error"}
        className="rounded-full p-0.5 text-muted-foreground hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
