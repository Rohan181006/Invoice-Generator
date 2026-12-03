"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ParticularSummary } from "@/lib/recipients/serialize";
import { parseNumericInput, sanitizeNumericInput } from "@/lib/utils";
import {
  recipientParticularFormSchema,
  toParticularFormValues,
  toRecipientParticularInput,
  type RecipientParticularFormValues,
} from "@/schemas/recipient-particular";

const moneyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

const defaultFormValues: RecipientParticularFormValues = {
  description: "",
  sacCode: "",
  defaultTaxType: "TAXABLE",
  defaultAmountRupees: null,
  defaultCgstPercent: 9,
  defaultSgstPercent: 9,
  defaultIgstPercent: 18,
};

export function ParticularsManager({
  recipientId,
  canEdit,
}: {
  recipientId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const form = useForm<RecipientParticularFormValues>({
    resolver: zodResolver(recipientParticularFormSchema),
    defaultValues: defaultFormValues,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["particulars", recipientId] });

  const query = useQuery({
    queryKey: ["particulars", recipientId, search],
    queryFn: async (): Promise<{ items: ParticularSummary[] }> => {
      const params = new URLSearchParams();
      if (search) {
        params.set("search", search);
      }
      const response = await fetch(
        `/api/recipients/${recipientId}/particulars?${params.toString()}`,
      );
      const payload = (await response.json()) as { items: ParticularSummary[]; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load saved particulars");
      }
      return payload;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: RecipientParticularFormValues) => {
      const input = toRecipientParticularInput(recipientId, values);
      const response = await fetch(
        editingId
          ? `/api/recipients/${recipientId}/particulars/${editingId}`
          : `/api/recipients/${recipientId}/particulars`,
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save the particular");
      }
    },
    onSuccess: async () => {
      setStatus("Saved particular updated.");
      setEditingId(null);
      form.reset(defaultFormValues);
      await invalidate();
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/recipients/${recipientId}/particulars/${id}`, {
        method: "DELETE",
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not delete the particular");
      }
    },
    onSuccess: async () => {
      setStatus("Saved particular deleted.");
      await invalidate();
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const onSubmit = form.handleSubmit((values) => {
    setStatus(null);
    saveMutation.mutate(values);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saved particulars</CardTitle>
        <CardDescription>
          Reusable line items for this recipient only. Rate defaults are shown in percent.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <Input
          className="max-w-sm"
          placeholder="Search description or SAC code"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="overflow-x-auto rounded-[16px] border border-border">
          <table className="w-full text-sm">
            <thead className="bg-panel text-left">
              <tr>
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Description</th>
                <th className="px-3 py-2 font-medium">SAC</th>
                <th className="px-3 py-2 font-medium">Tax</th>
                <th className="px-3 py-2 font-medium">Default amount</th>
                <th className="px-3 py-2 font-medium">Rates</th>
                <th className="px-3 py-2 font-medium">Used</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.items ?? []).map((item, index) => (
                <tr key={item.id} className="border-t transition-colors hover:bg-[var(--table-hover)]">
                  <td className="px-3 py-2 text-muted-foreground">{index + 1}</td>
                  <td className="px-3 py-2">{item.description}</td>
                  <td className="px-3 py-2">{item.sacCode || "—"}</td>
                  <td className="px-3 py-2">{item.defaultTaxType.replace("_", " ")}</td>
                  <td className="px-3 py-2">
                    {item.defaultAmount == null ? "—" : moneyFormatter.format(item.defaultAmount / 100)}
                  </td>
                  <td className="px-3 py-2">
                    {item.defaultTaxType === "TAXABLE"
                      ? `${item.defaultCgstRate / 100}% + ${item.defaultSgstRate / 100}% / ${item.defaultIgstRate / 100}% IGST`
                      : "—"}
                  </td>
                  <td className="px-3 py-2">{item.usageCount}</td>
                  <td className="px-3 py-2">
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canEdit}
                        onClick={() => {
                          setEditingId(item.id);
                          form.reset(toParticularFormValues(item));
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={!canEdit || deleteMutation.isPending}
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {(query.data?.items ?? []).length === 0 && !query.isPending && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                    No saved particulars yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Dialog open={Boolean(confirmDeleteId)} onOpenChange={(open) => !open && setConfirmDeleteId(null)}>
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-coral-fill text-coral-fill-foreground">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-heading">Delete saved particular?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Existing invoices using this item will not be affected.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDeleteId(null)}
                disabled={deleteMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (confirmDeleteId) {
                    deleteMutation.mutate(confirmDeleteId, {
                      onSuccess: () => setConfirmDeleteId(null),
                    });
                  }
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{deleteMutation.isPending ? "Deleting..." : "Confirm delete"}</span>
              </Button>
            </div>
          </div>
        </Dialog>

        {canEdit && (
          <form onSubmit={onSubmit} className="space-y-4 rounded-[16px] border border-border p-4">
            <h3 className="font-medium">{editingId ? "Edit particular" : "Add a particular"}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Input id="description" {...form.register("description")} />
                <FieldError message={form.formState.errors.description?.message} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sacCode">SAC code</Label>
                <Input id="sacCode" {...form.register("sacCode")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="defaultTaxType">Tax type</Label>
                <select
                  id="defaultTaxType"
                  className="flex h-12 w-full rounded-[12px] border border-input bg-card px-4 text-sm text-foreground transition-all duration-150 focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
                  {...form.register("defaultTaxType")}
                >
                  <option value="TAXABLE">Taxable</option>
                  <option value="NON_TAXABLE">Non-taxable</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="defaultAmountRupees">Default amount (Rs.)</Label>
                {(() => {
                  const defaultAmountReg = form.register("defaultAmountRupees", {
                    setValueAs: (value: unknown) => {
                      const clean = sanitizeNumericInput(String(value ?? ""), true);
                      return !clean || clean === "." ? null : parseNumericInput(clean);
                    },
                  });
                  return (
                    <Input
                      id="defaultAmountRupees"
                      type="text"
                      inputMode="decimal"
                      placeholder="Optional"
                      {...defaultAmountReg}
                      onChange={(event) => {
                        const clean = sanitizeNumericInput(event.target.value, true);
                        if (clean !== event.target.value) {
                          event.target.value = clean;
                        }
                        return defaultAmountReg.onChange(event);
                      }}
                    />
                  );
                })()}
              </div>
              {(
                [
                  ["defaultCgstPercent", "CGST %"],
                  ["defaultSgstPercent", "SGST %"],
                  ["defaultIgstPercent", "IGST %"],
                ] as const
              ).map(([fieldName, label]) => {
                const registration = form.register(fieldName, { setValueAs: parseNumericInput });
                return (
                  <div key={fieldName} className="space-y-2">
                    <Label htmlFor={fieldName}>{label}</Label>
                    <Input
                      id={fieldName}
                      type="text"
                      inputMode="decimal"
                      {...registration}
                      onChange={(event) => {
                        const clean = sanitizeNumericInput(event.target.value, true);
                        if (clean !== event.target.value) {
                          event.target.value = clean;
                        }
                        return registration.onChange(event);
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Saving..." : editingId ? "Update particular" : "Add particular"}
              </Button>
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditingId(null);
                    form.reset(defaultFormValues);
                  }}
                >
                  Cancel
                </Button>
              )}
              {status && <p className="text-sm text-muted-foreground">{status}</p>}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
