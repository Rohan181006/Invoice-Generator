"use client";

import Link from "next/link";
import { LEGAL_PLACEHOLDERS } from "@/legal.config";

const FOOTER_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/dpa", label: "DPA" },
  { href: "/cookies", label: "Cookies" },
  { href: "/security", label: "Security" },
  { href: "/subprocessors", label: "Sub-processors" },
  { href: "/legal", label: "Legal Center" },
] as const;

export function openCookiePreferencesModal() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("invoice-open-cookie-preferences"));
  }
}

export function PublicFooter({
  compact = false,
  internalOnly = process.env.NEXT_PUBLIC_DEPLOYMENT_MODE === "PRIVATE",
}: {
  compact?: boolean;
  internalOnly?: boolean;
}) {
  return (
    <footer
      className={
        compact
          ? "no-print border-t border-border bg-background/80 px-4 py-4 text-xs text-muted-foreground"
          : "no-print border-t border-border bg-panel/50 px-6 py-8 text-sm text-muted-foreground"
      }
    >
      <div
        className={
          compact
            ? "mx-auto flex max-w-6xl flex-col gap-3"
            : "mx-auto flex max-w-6xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        }
      >
        <div className="space-y-1">
          <p className="font-medium text-heading">
            Invoice Studio{internalOnly ? " · Internal use only" : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            {LEGAL_PLACEHOLDERS.COMPANY_LEGAL_NAME} · {LEGAL_PLACEHOLDERS.SUPPORT_EMAIL}
          </p>
        </div>

        <nav
          aria-label="Legal navigation"
          style={{ columnGap: "1rem", rowGap: "0.5rem" }}
          className="flex flex-wrap items-center gap-x-4 gap-y-2"
        >
          {FOOTER_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-block whitespace-nowrap px-1 py-0.5 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-heading hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={openCookiePreferencesModal}
            className="inline-block whitespace-nowrap px-1 py-0.5 text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-heading hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Manage cookies
          </button>
        </nav>
      </div>
    </footer>
  );
}
