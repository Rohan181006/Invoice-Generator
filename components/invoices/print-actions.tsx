"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function PrintActions({ invoiceId }: { invoiceId: string }) {
  const [preparing, setPreparing] = useState(false);

  async function handleDownloadPdf() {
    if (preparing) {
      return;
    }
    setPreparing(true);
    try {
      const response = await fetch(`/api/invoices/${invoiceId}/pdf`);
      if (!response.ok) {
        window.open(`/api/invoices/${invoiceId}/pdf`, "_blank", "noopener,noreferrer");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) {
        const link = document.createElement("a");
        link.href = url;
        link.download = `invoice-${invoiceId}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      setPreparing(false);
    }
  }

  return (
    <div className="no-print flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => window.print()}>Print</Button>
        <Button variant="outline" onClick={() => void handleDownloadPdf()} disabled={preparing}>
          {preparing ? "Preparing PDF…" : "Download PDF"}
        </Button>
      </div>
      <p className="max-w-xs text-right text-xs text-muted-foreground print:hidden">
        In the print dialog, set Margins to None and untick Headers and footers if they still
        appear.
      </p>
    </div>
  );
}
