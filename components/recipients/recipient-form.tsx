"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  FormProvider,
  useForm,
  useFormContext,
  type FieldErrors,
  type FieldPath,
} from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RecipientDetail } from "@/lib/recipients/serialize";
import { recipientSchema, type RecipientInput } from "@/schemas/recipient";

function fieldError(errors: FieldErrors<RecipientInput>, path: string): string | undefined {
  const found = path.split(".").reduce<unknown>((current, key) => {
    if (current && typeof current === "object") {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, errors);
  if (found && typeof found === "object" && "message" in found) {
    const message = (found as { message?: unknown }).message;
    return typeof message === "string" ? message : undefined;
  }
  return undefined;
}

function TextField({
  name,
  label,
  placeholder,
}: {
  name: FieldPath<RecipientInput>;
  label: string;
  placeholder?: string;
}) {
  const {
    register,
    formState: { errors },
  } = useFormContext<RecipientInput>();
  const message = fieldError(errors, name);

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} placeholder={placeholder} {...register(name)} />
      <FieldError message={message} />
    </div>
  );
}

const emptyRecipient: RecipientInput = {
  name: "",
  shortForm: "",
  address: { line1: "", line2: "", city: "", state: "", stateCode: "", pincode: "" },
  gstin: "",
  email: "",
  phone: "",
};

export function RecipientForm({ initialRecipient }: { initialRecipient?: RecipientDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<string | null>(null);
  const form = useForm<RecipientInput>({
    resolver: zodResolver(recipientSchema),
    defaultValues: initialRecipient
      ? {
          name: initialRecipient.name,
          shortForm: initialRecipient.shortForm,
          address: initialRecipient.address,
          gstin: initialRecipient.gstin,
          email: initialRecipient.email,
          phone: initialRecipient.phone,
        }
      : emptyRecipient,
  });

  const save = useMutation({
    mutationFn: async (values: RecipientInput) => {
      const isEdit = Boolean(initialRecipient);
      const response = await fetch(
        isEdit ? `/api/recipients/${initialRecipient?.id}` : "/api/recipients",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        },
      );
      const payload = (await response.json()) as { recipient?: RecipientDetail; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save the recipient");
      }
      return payload.recipient;
    },
    onSuccess: async (recipient) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["tax-bill"] }),
        queryClient.invalidateQueries({ queryKey: ["recipients"] }),
      ]);
      if (!initialRecipient && recipient) {
        router.push(`/recipients/${recipient.id}`);
      }
      setStatus("Recipient saved.");
      router.refresh();
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const onSubmit = form.handleSubmit((values) => {
    setStatus(null);
    save.mutate(values);
  });

  return (
    <FormProvider {...form}>
      <form onSubmit={onSubmit} noValidate className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Recipient details</CardTitle>
            <CardDescription>Used as the default snapshot on new invoices.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField name="name" label="Name" />
            <TextField
              name="shortForm"
              label="Short form (Tax Bill only)"
              placeholder="e.g. ABC"
            />
            <TextField name="gstin" label="GSTIN" />
            <TextField name="email" label="Email" />
            <TextField name="phone" label="Phone" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Address</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField name="address.line1" label="Address line 1" />
            <TextField name="address.line2" label="Address line 2" />
            <TextField name="address.city" label="City" />
            <TextField name="address.state" label="State" />
            <TextField name="address.stateCode" label="State code" />
            <TextField name="address.pincode" label="Pincode" />
          </CardContent>
        </Card>
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={form.formState.isSubmitting || save.isPending}>
            {form.formState.isSubmitting || save.isPending ? "Saving..." : "Save recipient"}
          </Button>
          {status && <p className="text-sm text-muted-foreground">{status}</p>}
        </div>
      </form>
    </FormProvider>
  );
}
