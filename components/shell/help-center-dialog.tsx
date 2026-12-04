"use client";

import Link from "next/link";
import { Dialog } from "@/components/ui/dialog";

const HELP_LEGAL_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/dpa", label: "DPA" },
  { href: "/cookies", label: "Cookies" },
  { href: "/security", label: "Security" },
  { href: "/subprocessors", label: "Sub-processors" },
  { href: "/settings/privacy", label: "Privacy & Data" },
] as const;

export function HelpCenterDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-heading">Help Center</h2>
        <p className="text-sm text-muted-foreground">
          Quick tips for creating GST-compliant invoices and monthly Tax Bills:
        </p>
        <ul className="space-y-2 text-sm text-foreground">
          <li>• Select a recipient in Bill to so their address and saved particulars load automatically.</li>
          <li>• Invoices auto-save continuously while you type and update the live preview sheet.</li>
          <li>• Use Reports to review monthly GMR Warehouse Charges and export the Excel register.</li>
        </ul>
        <div className="border-t border-border pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Legal &amp; Privacy
          </p>
          <div
            style={{ columnGap: "1rem", rowGap: "0.5rem" }}
            className="flex flex-wrap gap-x-4 gap-y-2"
          >
            {HELP_LEGAL_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => onOpenChange(false)}
                className="inline-block whitespace-nowrap px-1 py-0.5 text-xs font-medium text-muted-foreground underline-offset-4 hover:text-heading hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
