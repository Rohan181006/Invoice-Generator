"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { FieldErrors, FieldPath } from "react-hook-form";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { AccentColorField } from "@/components/company/accent-color-field";
import { FileUploadField } from "@/components/company/file-upload-field";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { maskBankAccountNumber } from "@/lib/privacy/mask";
import { parseNumericInput, sanitizeNumericInput } from "@/lib/utils";
import type { CompanyProfileValues } from "@/schemas/tenant";

function fieldError(errors: FieldErrors<CompanyProfileValues>, path: string): string | undefined {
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
  type = "text",
  placeholder,
}: {
  name: FieldPath<CompanyProfileValues>;
  label: string;
  type?: "text" | "email" | "tel" | "number";
  placeholder?: string;
}) {
  const {
    register,
    formState: { errors },
  } = useFormContext<CompanyProfileValues>();
  const message = fieldError(errors, name);

  if (type === "number") {
    const registration = register(name, { setValueAs: parseNumericInput });
    return (
      <div className="space-y-2">
        <Label htmlFor={name}>{label}</Label>
        <Input
          id={name}
          type="text"
          inputMode="numeric"
          placeholder={placeholder}
          {...registration}
          onChange={(event) => {
            const clean = sanitizeNumericInput(event.target.value, false);
            if (clean !== event.target.value) {
              event.target.value = clean;
            }
            return registration.onChange(event);
          }}
        />
        <FieldError message={message} className="text-sm" />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} type={type} placeholder={placeholder} {...register(name)} />
      <FieldError message={message} className="text-sm" />
    </div>
  );
}

function TextareaField({
  name,
  label,
  rows = 3,
}: {
  name: FieldPath<CompanyProfileValues>;
  label: string;
  rows?: number;
}) {
  const {
    register,
    formState: { errors },
  } = useFormContext<CompanyProfileValues>();
  const message = fieldError(errors, name);

  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <textarea
        id={name}
        rows={rows}
        className="flex w-full rounded-[12px] border border-input bg-card px-4 py-3 text-sm text-foreground transition-all duration-150 placeholder:text-placeholder focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
        {...register(name)}
      />
      <FieldError message={message} className="text-sm" />
    </div>
  );
}

export function IdentityFields() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="name" label="Company name" />
      <TextField name="email" label="Email" type="email" />
      <TextField name="phone" label="Phone" type="tel" />
    </div>
  );
}

export function AddressFields() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="address.line1" label="Address line 1" />
      <TextField name="address.line2" label="Address line 2" />
      <TextField name="address.city" label="City" />
      <TextField name="address.state" label="State" />
      <TextField name="address.stateCode" label="State code (2 digits)" placeholder="27" />
      <TextField name="address.pincode" label="Pincode" placeholder="400001" />
    </div>
  );
}

export function TaxFields() {
  const { watch } = useFormContext<CompanyProfileValues>();
  const highCourtCity = (watch("highCourtCity") ?? "").trim();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="gstin" label="GSTIN" placeholder="27AAPFU0939F1ZV" />
      <TextField
        name="highCourtCity"
        label="High Court city"
        placeholder="e.g. Mumbai"
      />
      <div className="rounded-[8px] border border-border bg-panel px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
        Jurisdiction line:{" "}
        <span className="font-medium text-heading">
          {highCourtCity
            ? `Any Disputes are subjected for ${highCourtCity} jurisdiction`
            : "Enter the High Court city in your state."}
        </span>
      </div>
    </div>
  );
}

function MaskedBankAccountInput({ index }: { index: number }) {
  const { register, control, formState } = useFormContext<CompanyProfileValues>();
  const [revealed, setRevealed] = useState(false);
  const [focused, setFocused] = useState(false);
  const fieldName = `bankAccounts.${index}.accountNumber` as const;
  const value = useWatch({ control, name: fieldName }) ?? "";
  const reg = register(fieldName);

  const showPlain = revealed || focused || !value;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={fieldName}>Account number</Label>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={revealed ? "Hide account number" : "Reveal account number"}
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{revealed ? "Hide" : "Reveal"}</span>
        </button>
      </div>
      {showPlain ? (
        <Input
          id={fieldName}
          type="text"
          autoComplete="off"
          {...reg}
          onFocus={() => setFocused(true)}
          onBlur={(e) => {
            setFocused(false);
            return reg.onBlur(e);
          }}
        />
      ) : (
        <Input
          id={fieldName}
          type="text"
          readOnly
          value={maskBankAccountNumber(value)}
          onFocus={() => setFocused(true)}
          aria-label="Masked account number"
        />
      )}
      <FieldError message={fieldError(formState.errors, fieldName)} />
    </div>
  );
}

export function BankFields() {
  const { control, register } = useFormContext<CompanyProfileValues>();
  const { fields, append, remove } = useFieldArray({ control, name: "bankAccounts" });

  return (
    <div className="space-y-4">
      {fields.map((field, index) => (
        <div key={field.id} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <MaskedBankAccountInput index={index} />
          <TextField name={`bankAccounts.${index}.bankName`} label="Bank name" />
          <TextField name={`bankAccounts.${index}.branch`} label="Branch" />
          <TextField name={`bankAccounts.${index}.ifsc`} label="IFSC" placeholder="HDFC0001234" />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              {...register(`bankAccounts.${index}.isDefault`)}
            />
            Default account
          </label>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" size="sm" onClick={() => remove(index)}>
              Remove account
            </Button>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          append({ accountNumber: "", bankName: "", branch: "", ifsc: "", isDefault: fields.length === 0 })
        }
      >
        Add bank account
      </Button>
    </div>
  );
}

export function BrandingFields({ disabled = false }: { disabled?: boolean }) {
  const { watch, setValue } = useFormContext<CompanyProfileValues>();

  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <FileUploadField
        kind="logo"
        label="Company logo"
        disabled={disabled}
        value={watch("logoFileId") ?? ""}
        onChange={(fileId) => setValue("logoFileId", fileId, { shouldDirty: true })}
      />
      <FileUploadField
        kind="signature"
        label="Digital signature"
        disabled={disabled}
        value={watch("signatureFileId") ?? ""}
        onChange={(fileId) => setValue("signatureFileId", fileId, { shouldDirty: true })}
      />
      <div className="min-w-0 sm:col-span-2">
        <AccentColorField disabled={disabled} />
      </div>
    </div>
  );
}

export function PreferencesFields() {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField name="invoicePrefix" label="Invoice prefix" placeholder="INV" />
      <TextField name="financialYearStartMonth" label="Financial year start month (1-12)" type="number" />
      <div className="sm:col-span-2">
        <TextareaField name="defaultTerms" label="Default terms" />
      </div>
    </div>
  );
}
