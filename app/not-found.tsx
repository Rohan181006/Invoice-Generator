import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-[12px] border border-border bg-card p-8 text-center shadow-soft space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">404</p>
        <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Page not found</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The page or invoice you requested could not be found. It may have been moved or deleted.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button asChild>
            <Link href="/dashboard">Go to dashboard</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/invoices">View invoices</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
