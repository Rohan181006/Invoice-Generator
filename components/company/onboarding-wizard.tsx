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
    fields: ["name", "email", "phone"],
    Content: IdentityFields,
  },
  {
    title: "Address & tax",
    description: "Your registered address and tax identifiers.",
    fields: ["address.line1", "address.line2", "address.city", "address.state", "address.stateCode", "address.pincode", "gstin", "highCourtCity"],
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
  {
    title: "Google Drive",
    description: "Connect Drive to finish setting up your company.",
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
      setStep(steps.length - 1);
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
        setStep(steps.length - 1);
        if (driveResult === "authorization-cancelled") {
          setStatus("Google Drive authorization was cancelled. Connect Drive to finish setup.");
        } else if (driveResult !== "connected") {
          setStatus("Google Drive could not connect. Try again to finish setup.");
        }
      });
    }
  }, []);

  useEffect(() => {
    if (step !== steps.length - 1) return;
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
  const isDriveStep = step === steps.length - 1;
  const isLastProfileStep = step === steps.length - 2;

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
            {isDriveStep ? (
              <div className="space-y-4">
                <div className="space-y-2 rounded-[12px] border border-border bg-panel p-4 text-sm text-muted-foreground">
                  <p className="font-medium text-heading">Why connect Google Drive?</p>
                  <p>
                    Invoice Studio stores a copy of each finalized invoice PDF in a dedicated folder
                    so your team can find it later.
                  </p>
                  <p>
                    Google only grants access to files created by Invoice Studio or opened with it.
                    The app cannot browse unrelated files in your Drive.
                  </p>
                </div>
                {driveLoading ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    Checking Google Drive connection…
                  </p>
                ) : driveConnected ? (
                  <p role="status" className="text-sm font-medium text-status-paid">
                    Google Drive is connected.
                  </p>
                ) : driveNeedsReconnect ? (
                  <p role="status" className="text-sm text-muted-foreground">
                    Google Drive needs to be reconnected.
                  </p>
                ) : (
                  <p role="status" className="text-sm text-muted-foreground">
                    Connect Google Drive to finish company setup.
                  </p>
                )}
                {status && <FieldError message={status} />}
                <Link
                  href="/api/drive/oauth/start?returnTo=onboarding"
                  className="inline-flex min-h-11 items-center justify-center rounded-[8px] border border-input bg-card px-4 text-sm font-semibold text-heading hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {driveConnected || driveNeedsReconnect ? "Reconnect Google Drive" : "Connect Google Drive"}
                </Link>
              </div>
            ) : needsTenantCreation && step === 3 ? (
              <div className="space-y-3 rounded-[12px] border border-border bg-panel p-4 text-sm text-muted-foreground">
                <p className="font-medium text-heading">Optional branding</p>
                <p>
                  You can add your logo and signature later in Company settings.
                </p>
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
              {isDriveStep ? (
                <Button
                  key="finish-setup"
                  type="button"
                  disabled={!driveConnected || driveLoading || complete.isPending}
                  onClick={() => {
                    setStatus(null);
                    complete.mutate();
                  }}
                >
                  {complete.isPending ? "Finishing setup…" : "Finish setup"}
                </Button>
              ) : isLastProfileStep ? (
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
      </form>
    </FormProvider>
  );
}
