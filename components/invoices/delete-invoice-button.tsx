"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field-error";

type Props = {
  invoiceId: string;
  invoiceNumber?: string;
  redirectTo?: string;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
  label?: string;
};

export function DeleteInvoiceButton({
  invoiceId,
  invoiceNumber,
  redirectTo,
  size = "sm",
  variant = "destructive",
  label = "Delete",
}: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const remove = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/invoices/${invoiceId}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Deleting invoice failed");
      }
    },
    onSuccess: () => {
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ["invoices"] });
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
    },
    onError: (error: Error) => {
      setErrorMessage(error.message);
    },
  });

  const target = invoiceNumber ? ` ${invoiceNumber}` : "";

  return (
    <>
      <Button
        type="button"
        size={size}
        variant={variant}
        disabled={remove.isPending}
        onClick={(event) => {
          event.stopPropagation();
          setErrorMessage(null);
          setConfirmOpen(true);
        }}
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{remove.isPending ? "Deleting..." : label}</span>
      </Button>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-coral-fill text-coral-fill-foreground">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-heading">Delete invoice{target}?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                This action cannot be undone.
              </p>
            </div>
          </div>

          <FieldError message={errorMessage} />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={remove.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{remove.isPending ? "Deleting..." : "Confirm delete"}</span>
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
