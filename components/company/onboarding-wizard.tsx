"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { getCsrfToken, useSession } from "next-auth/react";
import Link from "next/link";
import { startTransition, useEffect, useState, type ComponentType } from "react";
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
    fields: [
      "name",
      "email",
      "phone",
      "address.line1",
      "address.line2",
      "address.city",
      "address.state",
      "address.stateCode",
      "address.pincode",
      "gstin",
      "highCourtCity",
    ],
    Content: () => (
      <div className="space-y-6">
        <IdentityFields />
        <AddressFields />
        <TaxFields />
      </div>
    ),
  },
  {
    title: "Invoice preferences",
    description: "Footer details and numbering defaults.",
    fields: [
      "bankAccounts",
      "invoicePrefix",
      "financialYearStartMonth",
      "defaultTerms",
      "logoFileId",
      "signatureFileId",
    ],
    Content: () => (
      <div className="space-y-6">
        <BankFields />
        <PreferencesFields />
        <BrandingFields />
      </div>
    ),
  },
  {
    title: "Google Drive",
    description: "Invoice PDF storage",
    fields: [],
    Content: () => null,
  },
  {
    title: "Your workspace is ready",
    description: "Your company profile and Google Drive connection are set up.",
    fields: [],
    Content: () => null,
  },
];

export function OnboardingWizard({
  initialProfile,
  needsTenantCreation = false,
}: {
  initialProfile: CompanyProfileValues;
  needsTenantCreation?: boolean;
}) {
  const { update: updateSession } = useSession();
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveNeedsReconnect, setDriveNeedsReconnect] = useState(false);
  const form = useForm<OnboardingProfileValues, unknown, OnboardingProfileValues>({
    resolver: zodResolver(onboardingProfileSchema),
    defaultValues: initialProfile,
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
        onboardingComplete: false,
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
              onboardingComplete: false,
            },
          }),
        });
      }
      setStatus(null);
      setStep(steps.length - 2);
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const complete = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/company/onboarding/complete", { method: "POST" });
      const payload = (await response.json()) as {
        error?: string;
        tenantId?: string;
        onboardingComplete?: boolean;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not finish company setup");
      }
      return payload;
    },
    onSuccess: async (payload) => {
      const updated = await updateSession({
        tenantId: payload.tenantId,
        onboardingComplete: true,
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
            },
          }),
        });
      }
      window.location.replace("/dashboard");
    },
    onError: (error: Error) => setStatus(error.message),
  });

  useEffect(() => {
    const driveResult = new URLSearchParams(window.location.search).get("drive");
    if (driveResult) {
      startTransition(() => {
        setStep(driveResult === "connected" ? steps.length - 1 : steps.length - 2);
        if (driveResult === "authorization-cancelled") {
          setStatus("Connection cancelled. Connect Google Drive to finish setup.");
        } else if (driveResult !== "connected") {
          setStatus("Connection failed. Try again to finish setup.");
        } else {
          setStatus(null);
        }
      });
    }
  }, []);

  useEffect(() => {
    if (step !== steps.length - 2 && step !== steps.length - 1) return;
    let active = true;
    startTransition(() => setDriveLoading(true));
    void fetch("/api/drive/status", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as {
          connected?: boolean;
          authStatus?: "CONNECTED" | "REAUTH_REQUIRED";
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? "Could not check Google Drive status");
        if (active) {
          setDriveNeedsReconnect(payload.authStatus === "REAUTH_REQUIRED");
          setDriveConnected(payload.connected === true && payload.authStatus !== "REAUTH_REQUIRED");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setDriveConnected(false);
          setDriveNeedsReconnect(false);
          setStatus(error instanceof Error ? error.message : "Could not check Google Drive status");
        }
      })
      .finally(() => {
        if (active) setDriveLoading(false);
      });
    return () => {
      active = false;
    };
  }, [step]);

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
  const isDriveStep = step === steps.length - 2;
  const isReadyStep = step === steps.length - 1;
  const isLastProfileStep = step === steps.length - 3;
  const driveStatusMessage = driveLoading
    ? "Checking Google Drive connection…"
    : driveConnected
      ? "Google Drive is connected."
      : driveNeedsReconnect
        ? "Google Drive needs to be reconnected."
        : "Connection required";

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate>
        {isDriveStep ? (
          <div className="grid max-w-[1126px] grid-cols-1 gap-6 lg:grid-cols-[minmax(0,804px)_296px]">
            <Card>
              <CardHeader>
                <CardDescription>Company setup / Step {step + 1} of {steps.length}</CardDescription>
                <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
                  Your invoices, in your Drive
                </h1>
                <CardDescription>{currentStep.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <p
                  role="status"
                  className={
                    driveConnected
                      ? "rounded-[8px] bg-status-paid/10 px-4 py-3 text-sm font-medium text-status-paid"
                      : "rounded-[8px] bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive"
                  }
                >
                  {status ?? driveStatusMessage}
                </p>
                <p className="text-sm leading-6 text-muted-foreground">
                  Connect a Google Drive account to save invoice PDFs in a folder you control.
                  Sign-in and Drive access are separate.
                </p>
                <div className="rounded-[8px] border border-border bg-panel px-4 py-3">
                  <p className="text-xs font-medium text-muted-foreground">Google account</p>
                  <p className="mt-1 text-sm font-semibold text-heading">
                    {driveConnected ? "Connected to Google Drive" : "Choose an account on Google"}
                  </p>
                  {driveConnected && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {driveNeedsReconnect ? "Reconnect required" : "Connection verified"}
                    </p>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Only files created by Invoice Studio. Google handles authorization on its own page.
                </p>
                {status && !status.startsWith("Connection ") && (
                  <FieldError message={status} />
                )}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={save.isPending}
                    onClick={() => setStep((current) => Math.max(current - 1, 0))}
                  >
                    Back
                  </Button>
                  <div className="flex flex-wrap gap-3">
                    <Button asChild>
                      <Link href="/api/drive/oauth/start?returnTo=onboarding" prefetch={false}>
                        {driveConnected || driveNeedsReconnect
                          ? "Reconnect Google Drive"
                          : "Connect Google Drive"}
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!driveConnected || driveLoading}
                      onClick={() => setStep(steps.length - 1)}
                    >
                      Continue
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="flex flex-col">
              <CardHeader>
                <CardTitle>Know what stays yours</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between gap-8">
                <p className="text-sm leading-6 text-muted-foreground">
                  Invoice Studio creates one folder for PDFs it saves. It does not need access to
                  unrelated Drive files.
                </p>
                <p className="text-sm font-semibold text-status-paid">
                  Review or change access later.
                </p>
              </CardContent>
            </Card>
          </div>
        ) : isReadyStep ? (
          <Card className="max-w-[804px]">
            <CardHeader>
              <CardDescription>Company setup / Step {step + 1} of {steps.length}</CardDescription>
              <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
                {currentStep.title}
              </h1>
              <CardDescription>{currentStep.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <p role="status" className="text-sm font-medium text-status-paid">
                {driveLoading ? "Checking Google Drive connection…" : driveStatusMessage}
              </p>
              {status && !status.startsWith("Connection ") && <FieldError message={status} />}
              <div className="flex justify-between">
                <Button
                  type="button"
                  variant="outline"
                  disabled={complete.isPending}
                  onClick={() => setStep(steps.length - 2)}
                >
                  Back
                </Button>
                <Button
                  type="button"
                  disabled={!driveConnected || driveLoading || complete.isPending}
                  onClick={() => {
                    setStatus(null);
                    complete.mutate();
                  }}
                >
                  {complete.isPending ? "Finishing setup…" : "Finish setup"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="max-w-3xl">
            <CardHeader>
              <CardDescription>Company setup / Step {step + 1} of {steps.length}</CardDescription>
              <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
                {currentStep.title}
              </h1>
              <CardDescription>{currentStep.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {needsTenantCreation && step === 1 ? (
                <div className="space-y-6">
                  <BankFields />
                  <PreferencesFields />
                  <div className="space-y-3 rounded-[12px] border border-border bg-panel p-4 text-sm text-muted-foreground">
                    <p className="font-medium text-heading">Optional branding</p>
                    <p>You can add your logo and signature later in Company settings.</p>
                  </div>
                </div>
              ) : (
                <Content />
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
                {isLastProfileStep ? (
                  <Button key="save-profile" type="submit" disabled={save.isPending}>
                    {save.isPending ? "Saving…" : "Save and continue"}
                  </Button>
                ) : (
                  <Button key="wizard-next" type="button" onClick={() => void goNext()}>
                    Continue
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </form>
    </FormProvider>
  );
}
