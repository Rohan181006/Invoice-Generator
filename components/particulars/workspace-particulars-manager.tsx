"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { WorkspaceParticularSummary } from "@/lib/recipients/serialize";
import { parseNumericInput, sanitizeNumericInput } from "@/lib/utils";
import {
  toWorkspaceParticularFormValues,
  toWorkspaceParticularInput,
  workspaceParticularFormSchema,
  type WorkspaceParticularFormValues,
} from "@/schemas/particular";

const defaultFormValues: WorkspaceParticularFormValues = {
  description: "",
  sacCode: "",
  defaultTaxType: "TAXABLE",
  defaultCgstPercent: 9,
  defaultSgstPercent: 9,
  defaultIgstPercent: 18,
};

export function WorkspaceParticularsManager({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<WorkspaceParticularSummary | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const form = useForm<WorkspaceParticularFormValues>({
    resolver: zodResolver(workspaceParticularFormSchema),
    defaultValues: defaultFormValues,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["workspace-particulars"] });

  const query = useQuery({
    queryKey: ["workspace-particulars", search],
    queryFn: async (): Promise<{ items: WorkspaceParticularSummary[] }> => {
      const params = new URLSearchParams();
      if (search.trim()) {
        params.set("search", search.trim());
      }
      const response = await fetch(`/api/particulars?${params.toString()}`);
      const payload = (await response.json()) as {
        items?: WorkspaceParticularSummary[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load shared particulars");
      }
      return { items: payload.items ?? [] };
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: WorkspaceParticularFormValues) => {
      const response = await fetch(
        editingId ? `/api/particulars/${editingId}` : "/api/particulars",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toWorkspaceParticularInput(values)),
        },
      );
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not save the particular");
      }
    },
    onSuccess: async () => {
      setStatus(editingId ? "Particular updated." : "Particular added.");
      setDialogOpen(false);
      setEditingId(null);
      form.reset(defaultFormValues);
      await invalidate();
    },
    onError: (error: Error) => setStatus(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/particulars/${id}`, { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not delete the particular");
      }
    },
    onSuccess: async () => {
      setStatus("Particular deleted.");
      setConfirmDelete(null);
      await invalidate();
    },
    onError: (error: Error) => setStatus(error.message),
  });

  function openCreate() {
    setEditingId(null);
    setStatus(null);
    form.reset(defaultFormValues);
    setDialogOpen(true);
  }

  function openEdit(item: WorkspaceParticularSummary) {
    setEditingId(item.id);
    setStatus(null);
    form.reset(toWorkspaceParticularFormValues(item));
    setDialogOpen(true);
  }

  const onSubmit = form.handleSubmit((values) => {
    setStatus(null);
    saveMutation.mutate(values);
  });

  const items = query.data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            className="pl-9"
            placeholder="Search particulars or SAC"
            aria-label="Search shared particulars"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {canEdit && (
          <Button type="button" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add particular
          </Button>
        )}
      </div>

      {status && !dialogOpen && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {query.isError && (
        <FieldError
          message={query.error instanceof Error ? query.error.message : "Could not load shared particulars"}
        />
      )}

      <div className="overflow-x-auto rounded-[12px] border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-panel text-left text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">Description</th>
              <th className="px-4 py-3 font-semibold">SAC</th>
              <th className="px-4 py-3 font-semibold">Tax type</th>
              <th className="px-4 py-3 font-semibold">Default GST rates</th>
              <th className="px-4 py-3 font-semibold">Used</th>
              {canEdit && <th className="px-4 py-3 text-right font-semibold">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={item.id}
                className="border-t border-border transition-colors hover:bg-[var(--table-hover)]"
              >
                <td className="px-4 py-3 font-data text-muted-foreground">{index + 1}</td>
                <td className="px-4 py-3 font-semibold text-heading">{item.description}</td>
                <td className="px-4 py-3 font-data">{item.sacCode || "—"}</td>
                <td className="px-4 py-3">
                  {item.defaultTaxType === "TAXABLE" ? "Taxable" : "Non-taxable"}
                </td>
                <td className="px-4 py-3 font-data text-muted-foreground">
                  {item.defaultTaxType === "TAXABLE"
                    ? `${item.defaultCgstRate / 100}% + ${item.defaultSgstRate / 100}% / ${item.defaultIgstRate / 100}% IGST`
                    : "—"}
                </td>
                <td className="px-4 py-3 font-data">{item.usageCount}</td>
                {canEdit && (
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => setConfirmDelete(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {items.length === 0 && !query.isPending && (
              <tr>
                <td
                  colSpan={canEdit ? 7 : 6}
                  className="px-4 py-10 text-center text-sm text-muted-foreground"
                >
                  {search.trim()
                    ? "No particulars match your search."
                    : "No shared particulars yet. Add one to reuse it across invoices."}
                </td>
              </tr>
            )}
            {query.isPending && (
              <tr>
                <td colSpan={canEdit ? 7 : 6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  Loading particulars…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => !open && setDialogOpen(false)}>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="pr-8">
            <h2 className="font-display text-xl font-bold text-heading">
              {editingId ? "Edit particular" : "Add particular"}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Description, SAC and default tax metadata are shared. Amounts are entered on each
              invoice.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="workspace-description">Description</Label>
            <Input id="workspace-description" {...form.register("description")} />
            <FieldError message={form.formState.errors.description?.message} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="workspace-sacCode">SAC code</Label>
              <Input id="workspace-sacCode" {...form.register("sacCode")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="workspace-taxType">Tax type</Label>
              <select
                id="workspace-taxType"
                className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
                {...form.register("defaultTaxType")}
              >
                <option value="TAXABLE">Taxable</option>
                <option value="NON_TAXABLE">Non-taxable</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["defaultCgstPercent", "CGST %"],
                ["defaultSgstPercent", "SGST %"],
                ["defaultIgstPercent", "IGST %"],
              ] as const
            ).map(([fieldName, label]) => {
              const registration = form.register(fieldName, { setValueAs: parseNumericInput });
              return (
                <div key={fieldName} className="space-y-1.5">
                  <Label htmlFor={`workspace-${fieldName}`}>{label}</Label>
                  <Input
                    id={`workspace-${fieldName}`}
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
          {status && (
            <p role="alert" className="text-sm text-destructive">
              {status}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending
                ? "Saving..."
                : editingId
                  ? "Update particular"
                  : "Add particular"}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={Boolean(confirmDelete)} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] bg-status-unpaid-bg text-status-unpaid">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-bold text-heading">Delete particular?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Existing invoices using this particular will not be affected.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmDelete(null)}
              disabled={deleteMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {deleteMutation.isPending ? "Deleting..." : "Confirm delete"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
