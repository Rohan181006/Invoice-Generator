"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Mail } from "lucide-react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useState } from "react";
import { useForm } from "react-hook-form";
import {
  AuthLayout,
  AuthSubmitButton,
  AuthTextField,
  AuthToast,
} from "@/components/auth/auth-layout";
import { GoogleAuthSection } from "@/components/auth/google-auth-button";
import { PasswordInput } from "@/components/auth/password-input";
import { loginFormSchema, type LoginFormValues } from "@/schemas/auth";

function mapOAuthError(code: string | null): string | null {
  if (!code) {
    return null;
  }
  if (code === "AccessDenied") {
    return "Google sign-in was cancelled.";
  }
  return "Google sign-in could not be completed. Please try again.";
}

function SignInUrlObserver({
  onNotice,
}: {
  onNotice: (toast: { message: string; variant: "error" | "success" } | null) => void;
}) {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const noticeParam = searchParams.get("notice");

  useEffect(() => {
    const mappedError = mapOAuthError(errorParam);
    if (mappedError) {
      onNotice({ message: mappedError, variant: "error" });
      return;
    }
    if (noticeParam === "password-updated") {
      onNotice({
        message: "Password updated. Please sign in.",
        variant: "success",
      });
    }
  }, [errorParam, noticeParam, onNotice]);

  return null;
}

export function SignInForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const idPrefix = useId();
  const [toast, setToast] = useState<{
    message: string;
    variant: "error" | "success";
  } | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    mode: "onTouched",
    defaultValues: { email: "", password: "", rememberMe: false },
  });

  const onSubmit = handleSubmit(async (values) => {
    setToast(null);
    const result = await signIn("credentials", {
      email: values.email,
      password: values.password,
      redirect: false,
    });

    if (result?.error) {
      setToast({ message: "Invalid email or password", variant: "error" });
      return;
    }

    router.push("/dashboard");
    router.refresh();
  });

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Continue with your email and password."
      embedded={embedded}
    >
      {!embedded && (
        <Suspense fallback={null}>
          <SignInUrlObserver onNotice={setToast} />
        </Suspense>
      )}
      <AuthToast
        message={toast?.message ?? null}
        variant={toast?.variant ?? "error"}
        onDismiss={() => setToast(null)}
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

          <PasswordInput
            id={`${idPrefix}-password`}
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            error={errors.password?.message}
            {...register("password")}
          />

          <div className="flex items-center gap-3 text-xs text-muted-foreground" role="separator" aria-label="or">
            <span className="h-px flex-1 bg-border" />
            <span>or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <GoogleAuthSection
            disabled={isSubmitting}
            embedded={embedded}
            onError={(message) => setToast({ message, variant: "error" })}
          />

          <AuthSubmitButton
            loading={isSubmitting}
            loadingLabel="Signing in…"
            label="Sign in"
          />

          <div className="flex items-center justify-between gap-3 text-sm">
            <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register("rememberMe")}
              />
              <span>Remember me</span>
            </label>
            <Link
              href="/forgot-password"
              className="font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
            >
              Forgot password?
            </Link>
          </div>

          <p className="text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href="/sign-up"
              className="font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
            >
              Create one
            </Link>
          </p>
      </form>
    </AuthLayout>
  );
}
