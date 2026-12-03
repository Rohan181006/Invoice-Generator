import type { CSSProperties } from "react";
import { notFound } from "next/navigation";
import { StatusBadge, type StatusBadgeStatus } from "@/components/status-badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_ACCENT_COLOR } from "@/lib/company/accent";

export const dynamic = "force-dynamic";

const appTokens = [
  { label: "background", className: "bg-background" },
  { label: "foreground", className: "bg-foreground" },
  { label: "card", className: "bg-card" },
  { label: "primary", className: "bg-primary" },
  { label: "primary-hover", className: "bg-primary-hover" },
  { label: "secondary", className: "bg-secondary" },
  { label: "muted", className: "bg-muted" },
  { label: "muted-foreground", className: "bg-muted-foreground" },
  { label: "border", className: "bg-border" },
  { label: "destructive", className: "bg-destructive" },
  { label: "ring", className: "bg-ring" },
  { label: "sidebar", className: "bg-sidebar" },
  { label: "sidebar-foreground", className: "bg-sidebar-foreground" },
];

const statuses: StatusBadgeStatus[] = [
  "PAID",
  "PARTIAL",
  "UNPAID",
  "DRAFT",
  "FINAL",
  "CANCELLED",
];

function SampleInvoiceHeader() {
  return (
    <div
      className="invoice-theme-lock invoice-document invoice-preview"
      style={{ "--invoice-accent": DEFAULT_ACCENT_COLOR } as CSSProperties}
    >
      <div className="doc-topline">
        <strong>Demo Traders</strong>
        <div className="text-right">
          <div className="doc-title-bar">TAX INVOICE</div>
          <div>No: INV-0001</div>
        </div>
      </div>
      <table className="doc-table">
        <thead>
          <tr>
            <th>Description</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Professional services</td>
            <td>1,180.00</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>Grand total</td>
            <td className="doc-grand-total">1,180.00</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export default function DevThemePage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <main className="container space-y-8 py-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Theme preview</h1>
          <p className="text-sm text-muted-foreground">Dev-only token, component and print samples.</p>
        </div>
        <ThemeToggle />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">App tokens</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {appTokens.map((token) => (
            <div key={token.label} className="flex items-center gap-3 rounded-md border bg-card p-2">
              <span className={`h-8 w-8 shrink-0 rounded border ${token.className}`} aria-hidden="true" />
              <code className="text-xs">{token.label}</code>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Buttons and inputs</h2>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="destructive">Destructive</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="link">Link</Button>
          <div className="w-full max-w-xs space-y-2">
            <Label htmlFor="preview-input">Input</Label>
            <Input id="preview-input" placeholder="Focus to see the ring" />
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Status badges</h2>
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
          {statuses.map((status) => (
            <StatusBadge key={status} status={status} showIcon />
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Print palette ignores dark mode</h2>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border p-4">
            <p className="mb-3 text-sm font-medium">Light app theme</p>
            <SampleInvoiceHeader />
          </div>
          <div className="dark rounded-lg border p-4">
            <div className="rounded-lg border bg-card p-3 text-card-foreground">
              <p className="mb-3 text-sm font-medium">Dark app theme</p>
              <SampleInvoiceHeader />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
