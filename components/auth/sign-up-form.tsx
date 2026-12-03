"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Building2, Mail, User } from "lucide-react";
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
import { FieldError } from "@/components/ui/field-error";
import { signupFormSchema, type SignupFormValues } from "@/schemas/auth";

export function SignUpForm({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const idPrefix = useId();
  const [serverError, setServerError] = useState<string | null>(null);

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
      acceptLegal: false,
    },
  });

  const passwordValue = useWatch({ control, name: "password" }) ?? "";

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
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
      title="Create your account"
      subtitle="Start sending professional invoices today"
      embedded={embedded}
    >
      <AuthToast
        message={serverError}
        onDismiss={() => setServerError(null)}
        embedded={embedded}
      />

      <div className="space-y-5">
        <GoogleAuthSection
          disabled={isSubmitting}
          embedded={embedded}
          onError={(message) => setServerError(message)}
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

          <div className="space-y-1.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-muted-foreground">
              <input
                id={`${idPrefix}-acceptLegal`}
                type="checkbox"
                aria-invalid={Boolean(errors.acceptLegal)}
                aria-describedby={errors.acceptLegal ? `${idPrefix}-acceptLegal-error` : undefined}
                className="mt-1 h-4 w-4 shrink-0 rounded border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register("acceptLegal")}
              />
              <span>
                I agree to the{" "}
                <Link
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
                >
                  Terms and Conditions
                </Link>{" "}
                and have read the{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
                >
                  Privacy Policy
                </Link>
              </span>
            </label>
            <FieldError id={`${idPrefix}-acceptLegal-error`} message={errors.acceptLegal?.message} />
          </div>

          <AuthSubmitButton
            loading={isSubmitting}
            loadingLabel="Creating account…"
            label="Create account"
          />

          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href="/sign-in"
              className="font-bold text-foreground hover:text-coral hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-muted-foreground"
            >
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </AuthLayout>
  );
}
