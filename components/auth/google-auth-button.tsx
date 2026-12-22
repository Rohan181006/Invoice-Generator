"use client";

import { Loader2 } from "lucide-react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import { cn } from "@/lib/utils";

function GoogleLogoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.105-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.225 1.18-3.25 0-6.005-2.19-6.99-5.14H1.01v3.14C3.035 21.19 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.01 14.03a7.17 7.17 0 0 1 0-4.06V6.83H1.01a12 12 0 0 0 0 10.34l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.075 1.19 15.295 0 12 0 7.21 0 3.035 2.81 1.01 6.83l4 3.14c.985-2.95 3.74-5.22 6.99-5.22Z"
      />
    </svg>
  );
}

export function GoogleAuthSection({
  disabled = false,
  embedded = false,
  callbackUrl = "/dashboard",
  onError,
}: {
  disabled?: boolean;
  embedded?: boolean;
  callbackUrl?: string;
  onError?: (message: string) => void;
}) {
  const [loading, setLoading] = useState(false);

  async function handleGoogleSignIn() {
    if (loading || disabled) {
      return;
    }
    setLoading(true);
    if (embedded) {
      window.setTimeout(() => setLoading(false), 800);
      return;
    }
    try {
      const providersRes = await fetch("/api/auth/providers");
      if (providersRes.ok) {
        const providers = (await providersRes.json()) as Record<string, unknown>;
        if (!providers?.google) {
          onError?.(
            "Google sign-in is not configured yet. Add AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET in .env and restart the server.",
          );
          setLoading(false);
          return;
        }
      }
      await signIn("google", { callbackUrl });
    } catch {
      onError?.("Google sign-in could not be started. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <button
        type="button"
        disabled={disabled || loading}
        aria-busy={loading}
        onClick={() => void handleGoogleSignIn()}
        className={cn(
          "inline-flex h-[52px] w-full items-center justify-center gap-3 rounded-[8px] border border-input bg-card px-6 text-base font-semibold text-foreground transition-all duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-glow disabled:pointer-events-none disabled:opacity-70 sm:h-[56px]",
        )}
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleLogoIcon />
        )}
        <span aria-live="polite">
          {loading ? "Redirecting to Google…" : "Continue with Google"}
        </span>
      </button>

      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        By continuing, you agree to our{" "}
        <Link
          href="/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
        >
          Terms
        </Link>{" "}
        and{" "}
        <Link
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-foreground underline underline-offset-2 hover:text-primary"
        >
          Privacy Policy
        </Link>
        .
      </p>

      <div className="flex items-center gap-3" role="separator" aria-label="or">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          or
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}
