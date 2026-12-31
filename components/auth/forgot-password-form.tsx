"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Mail } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import {
  AuthLayout,
  AuthSubmitButton,
  AuthTextField,
  AuthToast,
} from "@/components/auth/auth-layout";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/schemas/auth";

export function ForgotPasswordForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const idPrefix = useId();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onTouched",
    defaultValues: { email: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    if (embedded) {
      return;
    }
    try {
      const response = await fetch("/api/password/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { error?: string; devCode?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to send verification code");
      }

      // Local development without SMTP: the server returns the code so the
      // verify page can display it instead of leaving the user stuck.
      const params = new URLSearchParams({ email: values.email });
      if (payload.devCode) {
        params.set("devCode", payload.devCode);
      }
      router.push(`/verify-code?${params.toString()}`);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Something went wrong");
    }
  });

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter your email and we'll send you a verification code"
      embedded={embedded}
      recovery
    >
      <AuthToast
        message={serverError}
        onDismiss={() => setServerError(null)}
        embedded={embedded}
      />

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <AuthTextField
          id={`${idPrefix}-email`}
          label="Email"
          type="email"
          icon={Mail}
          autoComplete="email"
          placeholder="you@company.com"
          error={errors.email?.message}
          {...register("email")}
        />

        <AuthSubmitButton
          loading={isSubmitting}
          loadingLabel="Sending…"
          label="Send code"
        />

        <p className="text-center text-sm text-muted-foreground">
          Remember your password?{" "}
          <Link
            href="/sign-in"
            className="font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
          >
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
