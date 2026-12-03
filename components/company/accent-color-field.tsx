"use client";

import type { CSSProperties } from "react";
import { useFormContext } from "react-hook-form";
import {
  DEFAULT_ACCENT_COLOR,
  hasAccentContrast,
  isAccentColor,
  suggestDarkerAccent,
} from "@/lib/company/accent";
import type { CompanyProfileValues } from "@/schemas/tenant";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AccentColorField({ disabled = false }: { disabled?: boolean }) {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<CompanyProfileValues>();

  const accent = watch("accentColor") ?? DEFAULT_ACCENT_COLOR;
  const companyName = watch("name") || "Your company";
  const pickerValue = isAccentColor(accent) ? accent : DEFAULT_ACCENT_COLOR;
  const needsDarkerShade = isAccentColor(accent) && !hasAccentContrast(accent);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        <div className="space-y-2">
          <Label htmlFor="accentColorPicker">Invoice accent color</Label>
          <Input
            id="accentColorPicker"
            type="color"
            aria-label="Invoice accent color picker"
            disabled={disabled}
            value={pickerValue}
            onChange={(event) =>
              setValue("accentColor", event.target.value.toUpperCase(), {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            className="h-10 w-16 cursor-pointer p-1"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="accentColor">Accent hex</Label>
          <Input
            id="accentColor"
            placeholder={DEFAULT_ACCENT_COLOR}
            disabled={disabled}
            {...register("accentColor")}
          />
          <FieldError message={errors.accentColor?.message} className="text-sm" />
        </div>
      </div>

      {needsDarkerShade && (
        <p role="alert" className="text-sm text-destructive">
          White text on this accent is below the WCAG AA 4.5:1 contrast minimum. Use a darker
          shade:{" "}
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              setValue("accentColor", suggestDarkerAccent(accent), {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
            className="font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {suggestDarkerAccent(accent)}
          </button>
        </p>
      )}

      <div className="w-full max-w-full overflow-x-auto rounded-[12px]">
        <div
          className="invoice-theme-lock invoice-document invoice-preview"
          style={{ "--invoice-accent": pickerValue } as CSSProperties}
        >
          <div className="doc-topline">
            <strong>{companyName}</strong>
            <div className="text-right">
              <div className="doc-title-bar">TAX INVOICE</div>
              <div>Preview</div>
            </div>
          </div>
          <table className="doc-table">
            <thead>
              <tr>
                <th>Description</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Professional services</td>
                <td>1,180.00</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-2 text-right">
            <span className="doc-grand-total">Grand total: 1,180.00</span>
          </div>
        </div>
      </div>
    </div>
  );
}
