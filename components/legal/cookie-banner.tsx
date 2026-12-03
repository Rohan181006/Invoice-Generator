"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { OPTIONAL_ANALYTICS_ENABLED } from "@/legal.config";

export const COOKIE_CONSENT_NAME = "invoice_cookie_consent";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

export type CookieConsentValue = {
  essential: true;
  analytics: boolean;
  version: string;
  updatedAt: string;
};

export function parseCookieConsent(rawCookieHeader: string): CookieConsentValue | null {
  const parts = rawCookieHeader.split(";").map((part) => part.trim());
  const entry = parts.find((part) => part.startsWith(`${COOKIE_CONSENT_NAME}=`));
  if (!entry) {
    return null;
  }
  try {
    const rawVal = decodeURIComponent(entry.slice(COOKIE_CONSENT_NAME.length + 1));
    const parsed = JSON.parse(rawVal) as Partial<CookieConsentValue>;
    return {
      essential: true,
      analytics: Boolean(parsed.analytics),
      version: typeof parsed.version === "string" ? parsed.version : "1.0",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

function writeConsentCookie(analytics: boolean): CookieConsentValue {
  const value: CookieConsentValue = {
    essential: true,
    analytics,
    version: "1.0",
    updatedAt: new Date().toISOString(),
  };
  document.cookie = `${COOKIE_CONSENT_NAME}=${encodeURIComponent(
    JSON.stringify(value),
  )}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
  return value;
}

export function CookieBanner() {
  const pathname = usePathname();
  const [hydrated, setHydrated] = useState(false);
  const [consent, setConsent] = useState<CookieConsentValue | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [analyticsDraft, setAnalyticsDraft] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const existing = parseCookieConsent(document.cookie);
      setConsent(existing);
      setAnalyticsDraft(Boolean(existing?.analytics));
      setHydrated(true);
    });

    const handleOpen = () => {
      const current = parseCookieConsent(document.cookie);
      setAnalyticsDraft(Boolean(current?.analytics));
      setManageOpen(true);
    };
    window.addEventListener("invoice-open-cookie-preferences", handleOpen);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener("invoice-open-cookie-preferences", handleOpen);
    };
  }, []);

  if (!hydrated || pathname.startsWith("/pdf-render")) {
    return null;
  }

  function saveChoice(analytics: boolean) {
    const next = writeConsentCookie(analytics);
    setConsent(next);
    setAnalyticsDraft(analytics);
    setManageOpen(false);
  }

  return (
    <>
      {consent === null && (
        <aside
          aria-label="Cookie notice"
          className="no-print w-full border-b border-border bg-card/95 px-4 py-2.5 shadow-soft backdrop-blur-sm sm:px-6"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-0.5 text-sm sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-2">
              <p className="font-semibold text-heading">
                {OPTIONAL_ANALYTICS_ENABLED ? "Cookie preferences" : "Essential cookies notice"}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {OPTIONAL_ANALYTICS_ENABLED
                  ? "We use essential cookies for sign-in and security. Optional analytics cookies are off by default unless you accept them."
                  : "Invoice Studio uses essential cookies for sign-in, security, and theme preferences. "}
                <Link href="/cookies" className="font-semibold text-primary underline">
                  Cookie Notice
                </Link>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {OPTIONAL_ANALYTICS_ENABLED ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => saveChoice(true)}
                  >
                    Accept
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => saveChoice(false)}
                  >
                    Reject
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setManageOpen(true)}
                  >
                    Manage
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setManageOpen(true)}
                  >
                    Manage
                  </Button>
                  <Button type="button" size="sm" onClick={() => saveChoice(false)}>
                    Got it
                  </Button>
                </>
              )}
            </div>
          </div>
        </aside>
      )}

      {manageOpen && (
        <Dialog open={manageOpen} onOpenChange={setManageOpen}>
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-heading">Cookie preferences</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Control how cookies are used in this browser. Read the{" "}
                <Link
                  href="/cookies"
                  onClick={() => setManageOpen(false)}
                  className="font-semibold text-primary underline"
                >
                  Cookie Notice
                </Link>
                .
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4 rounded-[12px] border border-border bg-panel p-3.5">
                <div>
                  <p className="text-sm font-semibold text-heading">Essential cookies</p>
                  <p className="text-xs text-muted-foreground">
                    Required for authentication, CSRF protection, password resets, and theme.
                  </p>
                </div>
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-soft-foreground">
                  Always on
                </span>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-[12px] border border-border bg-card p-3.5">
                <div>
                  <p className="text-sm font-semibold text-heading">Optional analytics</p>
                  <p className="text-xs text-muted-foreground">
                    {OPTIONAL_ANALYTICS_ENABLED
                      ? "Aggregate usage metrics (default off; loads only when accepted)."
                      : "Optional analytics are not enabled in this deployment."}
                  </p>
                </div>
                <Switch
                  aria-label="Enable optional analytics cookies"
                  checked={OPTIONAL_ANALYTICS_ENABLED && analyticsDraft}
                  disabled={!OPTIONAL_ANALYTICS_ENABLED}
                  onCheckedChange={setAnalyticsDraft}
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => saveChoice(false)}>
                Reject optional
              </Button>
              {OPTIONAL_ANALYTICS_ENABLED && (
                <Button type="button" variant="outline" size="sm" onClick={() => saveChoice(true)}>
                  Accept all
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => saveChoice(OPTIONAL_ANALYTICS_ENABLED && analyticsDraft)}
              >
                Save preferences
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
