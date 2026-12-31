"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  AuthLayout,
  AuthSubmitButton,
  AuthToast,
} from "@/components/auth/auth-layout";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordStrengthMeter } from "@/components/auth/password-strength";
import { resetPasswordFormSchema, type ResetPasswordFormValues } from "@/schemas/auth";

export function ResetPasswordForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const idPrefix = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const [succeeded, setSucceeded] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    mode: "onTouched",
    defaultValues: { password: "", confirmPassword: "" },
  });

  const passwordValue = useWatch({ control, name: "password" }) ?? "";

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    if (embedded) {
      return;
    }
    try {
      const response = await fetch("/api/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to reset password");
      }

      setSucceeded(true);
      window.setTimeout(() => {
        router.push("/sign-in?notice=password-updated");
      }, 900);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Something went wrong");
    }
  });

  return (
    <AuthLayout
      title="Set a new password"
      subtitle="Choose a strong password for your Invoice Studio account"
      embedded={embedded}
      recovery
    >
      <AuthToast
        message={serverError}
        onDismiss={() => setServerError(null)}
        embedded={embedded}
      />

      {succeeded ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col items-center space-y-3 py-4 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-heading">Password updated</p>
          <p className="text-sm text-muted-foreground">Redirecting to sign in…</p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <div className="space-y-2">
            <PasswordInput
              id={`${idPrefix}-password`}
              label="New password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              error={errors.password?.message}
              {...register("password")}
            />
            <PasswordStrengthMeter password={passwordValue} />
          </div>

          <PasswordInput
            id={`${idPrefix}-confirmPassword`}
            label="Confirm password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            error={errors.confirmPassword?.message}
            {...register("confirmPassword")}
          />

          <AuthSubmitButton
            loading={isSubmitting}
            loadingLabel="Resetting…"
            label="Reset password"
          />

          <p className="text-center text-sm text-muted-foreground">
            <Link
              href="/sign-in"
              className="font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
            >
              Back to sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
