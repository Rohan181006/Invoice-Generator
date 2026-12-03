"use client";

import { FileCheck2, ExternalLink } from "lucide-react";
import { getCsrfToken, signOut, useSession } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type MissingConsentDoc = {
  slug: "terms" | "privacy" | "dpa";
  title: string;
  version: string;
  changeSummary: string;
  href: string;
};

export function ConsentGateModal({
  missingDocs,
  defaultSignerName,
  hasTenant,
}: {
  missingDocs: MissingConsentDoc[];
  defaultSignerName: string;
  hasTenant: boolean;
}) {
  const { update: updateSession } = useSession();
  const [signerName, setSignerName] = useState(defaultSignerName);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const needsDpa = missingDocs.some((d) => d.slug === "dpa");

  async function acceptUpdatedTerms() {
    setError(null);
    if (needsDpa && signerName.trim().length < 2) {
      setError("Enter your full name to accept the updated Data Processing Agreement.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/legal/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documents: missingDocs.map((d) => d.slug),
          ...(needsDpa ? { signerName: signerName.trim() } : {}),
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        legalConsentCurrent?: boolean;
        termsPrivacyCurrent?: boolean;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not record your acceptance");
      }

      const updated = await updateSession({
        legalConsentCurrent: payload.legalConsentCurrent ?? true,
        termsPrivacyCurrent: payload.termsPrivacyCurrent ?? true,
      }).catch(() => null);

      if (!updated?.user?.legalConsentCurrent) {
        const csrfToken = await getCsrfToken();
        await fetch("/api/auth/session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            csrfToken,
            data: {
              legalConsentCurrent: payload.legalConsentCurrent ?? true,
              termsPrivacyCurrent: payload.termsPrivacyCurrent ?? true,
            },
          }),
        });
      }

      window.location.replace(hasTenant ? "/dashboard" : "/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record your acceptance");
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="consent-gate-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--scrim)] p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-[20px] border border-border bg-card p-6 shadow-popover sm:p-8">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
            <FileCheck2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 id="consent-gate-title" className="text-xl font-bold tracking-tight text-heading">
              We&apos;ve updated our Terms
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Review and accept the updated legal documents below to continue using Invoice Studio.
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-3">
          {missingDocs.map((doc) => (
            <li
              key={doc.slug}
              className="rounded-[14px] border border-border bg-panel p-4 text-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-heading">
                  {doc.title} (v{doc.version})
                </span>
                <Link
                  href={doc.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline underline-offset-2"
                >
                  <span>Read full text</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {doc.changeSummary}
              </p>
            </li>
          ))}
        </ul>

        {needsDpa && (
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="modalDpaSigner" className="text-xs">
              Authorized signer full name (for DPA)
            </Label>
            <Input
              id="modalDpaSigner"
              value={signerName}
              onChange={(event) => setSignerName(event.target.value)}
              placeholder="Your full name"
            />
          </div>
        )}

        <FieldError message={error} className="mt-3" />

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={() => signOut({ callbackUrl: "/sign-in" })}
          >
            Sign out
          </Button>
          <Button type="button" disabled={submitting} onClick={() => void acceptUpdatedTerms()}>
            {submitting ? "Saving..." : "Accept and continue"}
          </Button>
        </div>
      </div>
    </div>
  );
}
