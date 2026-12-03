"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

export function BatchPrintActions({
  totalPages,
  autoPrint = false,
}: {
  totalPages: number;
  autoPrint?: boolean;
}) {
  const printedRef = useRef(false);

  useEffect(() => {
    if (autoPrint && totalPages > 0 && !printedRef.current) {
      printedRef.current = true;
      const timer = window.setTimeout(() => window.print(), 250);
      return () => window.clearTimeout(timer);
    }
  }, [autoPrint, totalPages]);

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3">
      <div className="flex items-center gap-3">
        <Button asChild variant="outline">
          <Link href="/invoices">Back to invoices</Link>
        </Button>
        <span className="text-sm text-muted-foreground">
          {totalPages} {totalPages === 1 ? "page" : "pages"} ready to print
        </span>
      </div>
      <Button type="button" onClick={() => window.print()} disabled={totalPages === 0}>
        <Printer className="h-4 w-4" />
        Print all ({totalPages})
      </Button>
    </div>
  );
}
