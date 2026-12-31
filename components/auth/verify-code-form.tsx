"use client";

import { Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import {
  AuthLayout,
  AuthSubmitButton,
  AuthToast,
} from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

function maskEmailDisplay(email: string): string {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  if (atIndex <= 0) {
    return "your email";
  }
  return `${normalized[0] ?? "*"}***@${normalized.slice(atIndex + 1)}`;
}

function VerifyCodeInner({
  embedded = false,
  demoEmail = "alice@gmail.com",
}: {
  embedded?: boolean;
  demoEmail?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idPrefix = useId();

  const email = (embedded ? demoEmail : searchParams.get("email") || "").trim().toLowerCase();
  const initialDevCode = embedded ? null : searchParams.get("devCode");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shakeCount, setShakeCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendToast, setResendToast] = useState<string | null>(null);
  const [resendDevCode, setResendDevCode] = useState<string | null>(null);
  const devCode = resendDevCode ?? initialDevCode;
  const [countdown, setCountdown] = useState(embedded ? 60 : 60);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!embedded && !email) {
      router.replace("/forgot-password");
    }
  }, [email, embedded, router]);

  useEffect(() => {
    if (countdown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  function triggerCodeError(message: string) {
    setErrorMessage(message);
    setShakeCount((prev) => prev + 1);
  }

  function handleDigitChange(index: number, raw: string) {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      setErrorMessage(null);
      return;
    }

    if (clean.length > 1) {
      const slice = clean.slice(0, 6).split("");
      setDigits((prev) => {
        const next = [...prev];
        slice.forEach((char, offset) => {
          if (index + offset < 6) {
            next[index + offset] = char;
          }
        });
        return next;
      });
      setErrorMessage(null);
      const targetIndex = Math.min(index + slice.length, 5);
      inputRefs.current[targetIndex]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    setErrorMessage(null);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      if (digits[index]) {
        event.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index] = "";
          return next;
        });
        return;
      }
      if (index > 0) {
        event.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = "";
          return next;
        });
        inputRefs.current[index - 1]?.focus();
      }
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) {
      return;
    }
    event.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i] ?? "";
    }
    setDigits(next);
    setErrorMessage(null);
    const focusIndex = Math.min(pasted.length - 1, 5);
    inputRefs.current[Math.max(0, focusIndex)]?.focus();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const code = digits.join("");
    if (code.length !== 6) {
      triggerCodeError("Invalid or expired code");
      return;
    }
    if (embedded) {
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        triggerCodeError(payload.error ?? "Invalid or expired code");
        return;
      }

      router.push("/reset-password");
    } catch {
      triggerCodeError("Invalid or expired code");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (countdown > 0 || resending || embedded || !email) {
      return;
    }
    setResending(true);
    setErrorMessage(null);
    setResendToast(null);
    try {
      const response = await fetch("/api/password/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as {
        error?: string;
        message?: string;
        devCode?: string;
      };
      if (!response.ok) {
        triggerCodeError(payload.error ?? "Unable to resend code");
        return;
      }
      setResendDevCode(payload.devCode ?? null);
      setCountdown(60);
      setResendToast(payload.message ?? "If an account exists, we've sent a code");
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout
      title="Check your email"
      subtitle={`We sent a 6-digit code to ${maskEmailDisplay(email)}`}
      embedded={embedded}
      recovery
    >
      <AuthToast
        message={resendToast}
        variant="success"
        onDismiss={() => setResendToast(null)}
        embedded={embedded}
      />

      {devCode && (
        <div
          role="status"
          className="rounded-[8px] border border-dashed border-input bg-panel px-4 py-3 text-sm text-muted-foreground"
        >
          <p className="font-semibold text-heading">Development mode</p>
          <p className="mt-1">
            SMTP is not configured, so no email was sent. Use code{" "}
            <strong className="font-mono text-base tracking-[0.2em] text-heading">{devCode}</strong>.
          </p>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>6-digit verification code</span>
          </div>

          <fieldset
            key={shakeCount}
            className={cn("border-0 p-0", shakeCount > 0 && "animate-auth-shake")}
          >
            <legend className="sr-only">Enter the 6-digit verification code</legend>
            <div className="flex items-center justify-between gap-2 sm:gap-2.5">
              {digits.map((digit, index) => {
                const inputId = `${idPrefix}-digit-${index}`;
                return (
                  <div key={inputId} className="flex flex-col items-center">
                    <label htmlFor={inputId} className="sr-only">
                      Digit {index + 1} of 6
                    </label>
                    <input
                      ref={(el) => {
                        inputRefs.current[index] = el;
                      }}
                      id={inputId}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={1}
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      value={digit}
                      aria-invalid={Boolean(errorMessage)}
                      onChange={(event) => handleDigitChange(index, event.target.value)}
                      onKeyDown={(event) => handleKeyDown(index, event)}
                      onPaste={handlePaste}
                      className={cn(
                        "h-14 w-11 rounded-[8px] border border-input bg-[var(--auth-input-bg)] text-center text-2xl font-bold text-heading transition-all duration-150 focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none sm:h-[64px] sm:w-[56px]",
                        errorMessage && "border-destructive focus:border-destructive focus:shadow-none",
                      )}
                    />
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div aria-live="assertive">
            <FieldError message={errorMessage} />
          </div>
        </div>

        <AuthSubmitButton
          loading={submitting}
          loadingLabel="Verifying…"
          label="Verify code"
        />

        <div className="flex flex-col items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={countdown > 0 || resending}
            onClick={() => void handleResend()}
            className="h-10 px-4 text-sm font-semibold"
          >
            {resending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span aria-live="polite">
              {countdown > 0 ? `Resend code (${countdown}s)` : "Resend code"}
            </span>
          </Button>

          <Link
            href="/forgot-password"
            className="text-sm font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
          >
            Change email
          </Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function VerifyCodeForm({ embedded = false }: { embedded?: boolean }) {
  return (
    <Suspense fallback={null}>
      <VerifyCodeInner embedded={embedded} />
    </Suspense>
  );
}
