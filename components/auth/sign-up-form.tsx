"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, KeyRound, Mail, User } from "lucide-react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  AuthLayout,
  AuthSubmitButton,
  AuthTextField,
  AuthToast,
} from "@/components/auth/auth-layout";
import { GoogleAuthSection } from "@/components/auth/google-auth-button";
import { PasswordInput } from "@/components/auth/password-input";
import { PasswordStrengthMeter } from "@/components/auth/password-strength";
import { signupFormSchema, type SignupFormValues } from "@/schemas/auth";

export function SignUpForm({
  embedded = false,
  requiresEmailVerification = false,
}: {
  embedded?: boolean;
  requiresEmailVerification?: boolean;
}) {
  const router = useRouter();
  const idPrefix = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [resending, setResending] = useState(false);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupFormSchema),
    mode: "onTouched",
    defaultValues: {
      companyName: "",
      name: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const passwordValue = useWatch({ control, name: "password" }) ?? "";

  async function sendVerificationCode(email: string) {
    const response = await fetch("/api/auth/signup/verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) {
      const payload = (await response.json()) as { error?: string };
      throw new Error(payload.error ?? "Could not send the verification code");
    }
    setVerificationEmail(email);
    setVerificationCode("");
  }

  async function resendVerificationCode() {
    if (!verificationEmail) return;
    setServerError(null);
    setResending(true);
    try {
      await sendVerificationCode(verificationEmail);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Could not send the verification code");
    } finally {
      setResending(false);
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      if (requiresEmailVerification && verificationEmail !== values.email) {
        await sendVerificationCode(values.email);
        return;
      }
      if (requiresEmailVerification && !/^\d{6}$/.test(verificationCode)) {
        setServerError("Enter the 6-digit code from your email");
        return;
      }
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, ...(requiresEmailVerification ? { verificationCode } : {}) }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not create your workspace");
      }

      const result = await signIn("credentials", {
        email: values.email,
        password: values.password,
        redirect: false,
      });
      if (result?.error) {
        throw new Error("Account created, but automatic sign-in failed. Please sign in.");
      }

      router.push("/onboarding");
      router.refresh();
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Something went wrong");
    }
  });

  return (
    <AuthLayout
      title="Create account"
      subtitle="Create your account with your email and password."
      embedded={embedded}
    >
      <AuthToast
        message={serverError}
        onDismiss={() => setServerError(null)}
        embedded={embedded}
      />

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <AuthTextField
            id={`${idPrefix}-companyName`}
            label="Company name"
            icon={Building2}
            autoComplete="organization"
            placeholder="SR International"
            error={errors.companyName?.message}
            {...register("companyName")}
          />

          <AuthTextField
            id={`${idPrefix}-name`}
            label="Full name"
            icon={User}
            autoComplete="name"
            placeholder="Your full name"
            error={errors.name?.message}
            {...register("name")}
          />

          <AuthTextField
            id={`${idPrefix}-email`}
            label="Email"
            type="email"
            icon={Mail}
            autoComplete="email"
            placeholder="you@company.com"
            error={errors.email?.message}
            readOnly={verificationEmail !== null}
            {...register("email")}
          />

          <div className="space-y-2">
            <PasswordInput
              id={`${idPrefix}-password`}
              label="Password"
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

          {verificationEmail && (
            <div className="space-y-3">
              <p role="status" className="break-words text-sm text-muted-foreground">
                Enter the code sent to <strong>{verificationEmail}</strong>.
              </p>
              <AuthTextField
                id={`${idPrefix}-verificationCode`}
                label="Verification code"
                icon={KeyRound}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={verificationCode}
                onChange={(event) => setVerificationCode(event.target.value)}
              />
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-semibold">
                <button
                  type="button"
                  className="hover:underline disabled:opacity-50"
                  disabled={isSubmitting || resending}
                  onClick={resendVerificationCode}
                >
                  {resending ? "Sending code…" : "Resend code"}
                </button>
                <button
                  type="button"
                  className="hover:underline disabled:opacity-50"
                  disabled={isSubmitting || resending}
                  onClick={() => {
                    setVerificationEmail(null);
                    setVerificationCode("");
                    setServerError(null);
                  }}
                >
                  Change email
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3 text-xs text-muted-foreground" role="separator" aria-label="or">
            <span className="h-px flex-1 bg-border" />
            <span>or</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <GoogleAuthSection
            disabled={isSubmitting}
            embedded={embedded}
            onError={(message) => setServerError(message)}
          />

          <AuthSubmitButton
            loading={isSubmitting || resending}
            loadingLabel={requiresEmailVerification && !verificationEmail || resending ? "Sending code…" : "Creating account…"}
            label={requiresEmailVerification && !verificationEmail ? "Send verification code" : "Create account"}
          />

          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href="/sign-in"
              className="font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
            >
              Sign in
            </Link>
          </p>
      </form>
    </AuthLayout>
  );
}
