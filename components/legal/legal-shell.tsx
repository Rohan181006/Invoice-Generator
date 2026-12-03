import Link from "next/link";
import type { ReactNode } from "react";
import { LegalThemeToggle } from "@/components/legal/legal-actions";
import { PublicFooter } from "@/components/legal/public-footer";
import { Button } from "@/components/ui/button";

export function LegalShell({ children }: { children: ReactNode }) {
  const isDev = process.env.NODE_ENV !== "production";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#legal-main"
        className="no-print sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to document
      </a>

      {isDev && (
        <div
          role="status"
          className="no-print border-b border-border bg-primary-soft px-4 py-2 text-center text-xs font-semibold text-primary-soft-foreground"
        >
          DRAFT: requires legal review before launch.
        </div>
      )}

      <header className="no-print border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              href="/legal"
              className="flex items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-coral-fill text-coral-fill-foreground shadow-soft">
                <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                  <path d="M12 2L14.5 7.5L12 10L9.5 7.5L12 2ZM12 14L14.5 16.5L12 22L9.5 16.5L12 14ZM2 12L7.5 9.5L10 12L7.5 14.5L2 12ZM14 12L16.5 9.5L22 12L16.5 14.5L14 12Z" />
                </svg>
              </span>
              <span className="text-base font-semibold tracking-tight text-heading">
                Invoice Studio Legal
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <LegalThemeToggle />
            <Button asChild variant="outline" size="sm">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/dashboard">Open app</Link>
            </Button>
          </div>
        </div>
      </header>

      <main id="legal-main" className="legal-print-main flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
