"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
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
import { companyProfileSchema, type CompanyProfileValues } from "@/schemas/tenant";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function CompanyProfileForm({
  initialProfile,
  canEdit,
}: {
  initialProfile: CompanyProfileValues;
  canEdit: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const form = useForm<CompanyProfileValues, unknown, CompanyProfileValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: initialProfile,
  });

  const save = useMutation({
    mutationFn: async (values: CompanyProfileValues) => {
      const response = await fetch("/api/company/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save the profile");
      }
    },
    onSuccess: () => setStatus("Company profile saved."),
    onError: (error: Error) => setStatus(error.message),
  });

  const onSubmit = form.handleSubmit((values) => {
    setStatus(null);
    if (!values.highCourtCity?.trim()) {
      form.setError("highCourtCity", { message: "High Court city is required" });
      return;
    }
    save.mutate(values);
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        <Section title="Company identity" description="Shown in the invoice header.">
          <IdentityFields />
        </Section>
        <Section title="Registered address">
          <AddressFields />
        </Section>
        <Section title="Tax details">
          <TaxFields />
        </Section>
        <Section title="Bank accounts" description="These appear in the invoice footer.">
          <BankFields />
        </Section>
        <Section title="Branding">
          <BrandingFields disabled={!canEdit} />
        </Section>
        <Section title="Invoice defaults">
          <PreferencesFields />
        </Section>
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={!canEdit || save.isPending}>
            {save.isPending ? "Saving..." : "Save profile"}
          </Button>
          {status && <p className="text-sm text-muted-foreground">{status}</p>}
        </div>
      </form>
    </FormProvider>
  );
}
