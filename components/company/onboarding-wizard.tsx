"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { getCsrfToken, useSession } from "next-auth/react";
import Link from "next/link";
import { useState, type ComponentType } from "react";
import { FormProvider, useForm, type FieldPath } from "react-hook-form";
import {
  AddressFields,
  BankFields,
  BrandingFields,
  IdentityFields,
  PreferencesFields,
  TaxFields,
} from "@/components/company/profile-fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  onboardingProfileSchema,
  type CompanyProfileValues,
  type OnboardingProfileValues,
} from "@/schemas/tenant";

const steps: {
  title: string;
  description: string;
  fields: FieldPath<CompanyProfileValues>[];
  Content: ComponentType;
}[] = [
  {
    title: "Company details",
    description: "The name and contact details printed on your invoices.",
    fields: ["name", "email", "phone"],
    Content: IdentityFields,
  },
  {
    title: "Address & tax",
    description: "Your registered address and tax identifiers.",
    fields: ["address.line1", "address.line2", "address.city", "address.state", "address.stateCode", "address.pincode", "gstin"],
    Content: () => (
      <div className="space-y-6">
        <AddressFields />
        <TaxFields />
      </div>
    ),
  },
  {
    title: "Bank & preferences",
    description: "Footer details and numbering defaults.",
    fields: ["bankAccounts", "invoicePrefix", "financialYearStartMonth", "defaultTerms"],
    Content: () => (
      <div className="space-y-6">
        <BankFields />
        <PreferencesFields />
      </div>
    ),
  },
  {
    title: "Branding",
    description: "Optional logo and digital signature.",
    fields: ["logoFileId", "signatureFileId"],
    Content: () => <BrandingFields />,
  },
];

export function OnboardingWizard({
  initialProfile,
  needsTenantCreation = false,
  defaultSignerName = "",
}: {
  initialProfile: CompanyProfileValues;
  needsTenantCreation?: boolean;
  defaultSignerName?: string;
}) {
  const { update: updateSession, data: sessionData } = useSession();
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const form = useForm<OnboardingProfileValues, unknown, OnboardingProfileValues>({
    resolver: zodResolver(onboardingProfileSchema),
    defaultValues: {
      ...initialProfile,
      acceptDpa: false,
      dpaSignerName: defaultSignerName || sessionData?.user?.name || "",
    },
    mode: "onSubmit",
  });

  const save = useMutation({
    mutationFn: async (values: OnboardingProfileValues) => {
      const response = await fetch("/api/company/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as {
        error?: string;
        tenantId?: string;
        onboardingComplete?: boolean;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save your company profile");
      }
      return payload;
    },
    onSuccess: async (payload) => {
      const updated = await updateSession({
        tenantId: payload.tenantId,
        onboardingComplete: true,
        legalConsentCurrent: true,
      }).catch(() => null);
      if (!updated?.user?.tenantId) {
        const csrfToken = await getCsrfToken();
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            csrfToken,
            data: {
              tenantId: payload.tenantId,
              onboardingComplete: true,
              legalConsentCurrent: true,
            },
          }),
        });
      }
      window.location.replace("/dashboard");
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const goNext = async () => {
    const valid = await form.trigger(steps[step]?.fields as FieldPath<OnboardingProfileValues>[]);
    if (valid) {
      setStep((current) => Math.min(current + 1, steps.length - 1));
    }
  };

  const onSubmit = form.handleSubmit((values) => {
    setStatus(null);
    save.mutate(values);
  });

  const currentStep = steps[step];
  if (!currentStep) {
    return null;
  }
  const Content = currentStep.Content;
  const isLastStep = step === steps.length - 1;

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate>
        <Card className="max-w-3xl">
          <CardHeader>
            <CardDescription>
              Step {step + 1} of {steps.length}
            </CardDescription>
            <CardTitle>{currentStep.title}</CardTitle>
            <CardDescription>{currentStep.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {needsTenantCreation && step === 3 ? (
              <div className="space-y-3 rounded-[14px] border border-border bg-panel p-4 text-sm text-muted-foreground">
                <p className="font-medium text-heading">Optional branding</p>
                <p>
                  Finish creating your company first, then upload your logo and signature anytime
                  in Company settings.
                </p>
              </div>
            ) : (
              <Content />
            )}

            {isLastStep && (
              <div className="space-y-4 rounded-[14px] border border-border bg-panel p-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-heading">
                    Data Processing Agreement (DPA)
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    You are responsible for having a lawful basis to store your customers&apos;
                    details.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dpaSignerName" className="text-xs">
                    Authorized signer full name
                  </Label>
                  <Input
                    id="dpaSignerName"
                    placeholder="Full name"
                    {...form.register("dpaSignerName")}
                  />
                  <FieldError message={form.formState.errors.dpaSignerName?.message} />
                </div>

                <div className="space-y-1.5">
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-foreground">
                    <input
                      id="acceptDpa"
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 rounded border border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      {...form.register("acceptDpa")}
                    />
                    <span>
                      I accept the{" "}
                      <Link
                        href="/dpa"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-primary underline underline-offset-2"
                      >
                        Data Processing Agreement
                      </Link>{" "}
                      on behalf of this company.
                    </span>
                  </label>
                  <FieldError message={form.formState.errors.acceptDpa?.message} />
                </div>
              </div>
            )}

            <FieldError message={status} />
            <div className="flex justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={step === 0 || save.isPending}
                onClick={() => setStep((current) => Math.max(current - 1, 0))}
              >
                Back
              </Button>
              {isLastStep ? (
                <Button key="wizard-submit" type="submit" disabled={save.isPending}>
                  {save.isPending ? "Saving..." : "Finish setup"}
                </Button>
              ) : (
                <Button key="wizard-next" type="button" onClick={() => void goNext()}>
                  Continue
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </form>
    </FormProvider>
  );
}
