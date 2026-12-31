"use client";

import { AlertCircle, CheckCircle2, Loader2, X, type LucideIcon } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { FieldError } from "@/components/ui/field-error";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function AuthLayout({
  title,
  subtitle,
  embedded = false,
  recovery = false,
  children,
}: {
  title: string;
  subtitle: string;
  embedded?: boolean;
  recovery?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-h-screen bg-background text-foreground", embedded && "overflow-hidden rounded-[24px] border border-border")}>
      <main className="grid min-h-screen lg:grid-cols-[43.1%_56.9%]">
        <aside className={cn(
          "hidden min-h-screen flex-col justify-center bg-[#1d1842] px-12 text-[#f4eff3] lg:flex xl:px-[72px]",
          recovery && "lg:order-2",
        )}>
          <h2 className="max-w-[520px] font-display text-[40px] font-bold leading-[1.12] tracking-tight text-[#f4eff3]">
            {recovery ? "Get back to your invoices." : "Invoice Studio"}
          </h2>
          <p className="mt-4 max-w-[520px] text-lg leading-[27px] text-candle/90">
            {recovery
              ? "Use the code sent to your email. Your company data stays in your workspace."
              : "GST-ready invoicing, payments and A4 documents for Indian businesses."}
          </p>
          {recovery && (
            <div className="mt-7 rounded-[8px] bg-[#f1edf3] p-5 text-heading">
              <p className="text-xs font-semibold">Account recovery</p>
              <p className="mt-2 text-[28px] font-bold leading-tight">Email verification</p>
              <p className="mt-3 border-t border-border pt-3 text-sm">
                Check your work email for the code.
              </p>
            </div>
          )}
        </aside>

        <section className={cn(
          "flex min-h-screen flex-col px-6 pb-8 pt-12 sm:px-10 lg:justify-center lg:px-12 lg:py-12",
          recovery && "lg:order-1",
        )}>
          <Link
            href="/"
            className="mb-10 w-fit rounded-sm text-[28px] font-bold leading-none tracking-tight text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
          >
            Invoice Studio
          </Link>
          <div className="mx-auto w-full max-w-[520px] rounded-[12px] border border-border bg-card p-0 lg:p-10">
            <div className="mb-7">
              <h1 className="text-[28px] font-bold leading-tight tracking-tight text-heading sm:text-[32px]">
                {title}
              </h1>
              <p className="mt-1.5 text-sm text-muted-foreground sm:text-[15px]">{subtitle}</p>
            </div>
            {children}
          </div>
          {!embedded && (
            <nav
              aria-label="Legal navigation"
              className="mx-auto mt-auto flex w-full max-w-[520px] flex-wrap gap-x-4 gap-y-2 pt-10 text-xs text-muted-foreground lg:mt-8 lg:justify-center lg:pt-0"
            >
              {[
                { href: "/legal", label: "Legal center" },
                { href: "/terms", label: "Terms" },
                { href: "/privacy", label: "Privacy" },
                { href: "/cookies", label: "Cookies" },
                { href: "/security", label: "Security" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          )}
        </section>
      </main>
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
              "h-[52px] w-full rounded-[8px] border border-input bg-[var(--auth-input-bg)] pl-12 pr-4 text-base text-foreground transition-all duration-150 placeholder:text-placeholder focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none sm:h-[56px]",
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
        "inline-flex h-[56px] w-full items-center justify-center gap-2 rounded-[8px] bg-primary px-6 text-base font-semibold text-primary-foreground transition-all duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-glow disabled:pointer-events-none disabled:opacity-70",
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
        "z-50 flex items-start gap-2.5 rounded-[12px] border border-input border-l-4 bg-[var(--auth-card-bg)] px-4 py-3 text-sm shadow-popover",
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
