"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app:error-boundary]", error.digest ?? "unexpected-error");
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-[12px] border border-border bg-card p-8 text-center shadow-soft space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-destructive">500</p>
        <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Something went wrong</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          An unexpected error occurred while loading this page. Your saved invoice data is safe.
        </p>
        {error.digest && (
          <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button type="button" onClick={reset}>
            Try again
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
