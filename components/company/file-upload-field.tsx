"use client";

import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TenantFileKind } from "@/lib/gridfs/files";

type UploadResponse = { fileId: string; url: string };

export function FileUploadField({
  kind,
  value,
  onChange,
  label,
  disabled = false,
}: {
  kind: TenantFileKind;
  value: string;
  onChange: (fileId: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`/api/company/files?kind=${kind}`, {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as UploadResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Upload failed");
      }
      return payload;
    },
    onSuccess: (payload) => {
      setError(null);
      onChange(payload.fileId);
    },
    onError: (mutationError: Error) => setError(mutationError.message),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/company/files?kind=${kind}`, { method: "DELETE" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not remove the file");
      }
    },
    onSuccess: () => {
      setError(null);
      onChange("");
    },
    onError: (mutationError: Error) => setError(mutationError.message),
  });

  const busy = disabled || upload.isPending || remove.isPending;

  return (
    <div className="space-y-2 rounded-lg border p-4">
      <Label htmlFor={`${kind}-upload`}>{label}</Label>
      <p className="text-xs text-muted-foreground">PNG, JPG or WEBP, up to 2 MB.</p>
      <Input
        id={`${kind}-upload`}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            upload.mutate(file);
          }
        }}
      />
      {value && (
        <div className="flex items-center gap-4 pt-2">
          <Image
            src={`/api/files/${value}`}
            alt={`${label} preview`}
            width={120}
            height={60}
            unoptimized
            className="h-16 w-auto rounded border object-contain"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => remove.mutate()}
          >
            Remove
          </Button>
        </div>
      )}
      <FieldError message={error} />
    </div>
  );
}
