"use client";

import {
  ArrowRight,
  Building2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Pencil,
  Printer,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DeleteInvoiceButton } from "@/components/invoices/delete-invoice-button";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SpotlightCard } from "@/components/ui/spotlight-card";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/gst/money";
import type { InvoiceSummary } from "@/lib/invoices/serialize";

type Props = {
  companyName: string;
  onboardingCompleted: boolean;
  role: string;
  canDelete: boolean;
  invoiceCount: number;
  recipientCount: number;
  recentInvoices: InvoiceSummary[];
};

const quickActions = [
  {
    href: "/invoices/new",
    title: "Create invoice",
    description: "Start a new GST tax invoice with auto-numbering",
    icon: FilePlus2,
  },
  {
    href: "/invoices",
    title: "Browse invoices",
    description: "Filter, edit, and print or download PDFs",
    icon: FileText,
  },
  {
    href: "/recipients/new",
    title: "Add recipient",
    description: "Save customer GSTIN, address, and particulars",
    icon: UserPlus,
  },
  {
    href: "/tax-bill",
    title: "Monthly tax bill",
    description: "Review auto-calculated GMR Warehouse Charges and export Excel register",
    icon: FileSpreadsheet,
  },
  {
    href: "/settings/company",
    title: "Company settings",
    description: "Update logo, signature, bank details, and terms",
    icon: Building2,
  },
];

export function InteractiveDashboard({
  companyName,
  onboardingCompleted,
  role,
  canDelete,
  invoiceCount,
  recipientCount,
  recentInvoices,
}: Props) {
  const router = useRouter();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Interactive workspace — hover cards or press{" "}
            <kbd className="rounded border px-1.5 py-0.5 text-xs">Ctrl+K</kbd> to jump anywhere.
          </p>
        </div>
        <Button asChild className="group">
          <Link href="/invoices/new">
            <FilePlus2 className="h-4 w-4" />
            New invoice
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </Button>
      </div>

      {/* Interactive overview cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Link href={onboardingCompleted ? "/settings/company" : "/onboarding"} className="block">
          <SpotlightCard interactive className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{companyName}</CardTitle>
                <Building2 className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-heading" />
              </div>
              <CardDescription>Company profile</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
              <span>{onboardingCompleted ? "Profile configured" : "Complete company setup"}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:text-heading" />
            </CardContent>
          </SpotlightCard>
        </Link>

        <Link href="/recipients" className="block">
          <SpotlightCard interactive className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{recipientCount}</CardTitle>
                <ShieldCheck className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-heading" />
              </div>
              <CardDescription>Recipients</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
              <span>Role: {role}</span>
              <span className="inline-flex items-center gap-1 group-hover:text-heading">
                <ShieldCheck className="h-3.5 w-3.5" />
                Manage
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </CardContent>
          </SpotlightCard>
        </Link>

        <Link href="/invoices" className="block">
          <SpotlightCard interactive className="h-full">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>{invoiceCount}</CardTitle>
                <FileText className="h-5 w-5 text-muted-foreground transition-colors group-hover:text-heading" />
              </div>
              <CardDescription>Invoices</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
              <span>View, edit, and print invoices</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 group-hover:text-heading" />
            </CardContent>
          </SpotlightCard>
        </Link>
      </div>

      {/* Quick actions grid */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link key={action.href} href={action.href} className="block">
                <SpotlightCard interactive className="h-full p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="rounded-full bg-primary-soft p-2.5 text-primary-soft-foreground transition-colors group-hover:bg-coral-fill group-hover:text-coral-fill-foreground">
                      <Icon className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:text-heading group-hover:opacity-100" />
                  </div>
                  <div className="mt-3 font-medium text-heading">{action.title}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{action.description}</p>
                </SpotlightCard>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Recent invoices with hover actions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
            Recent invoices
          </h2>
          <Link
            href="/invoices"
            className="inline-flex min-h-10 items-center py-2 text-xs font-medium text-primary-soft-foreground hover:underline sm:min-h-0 sm:py-0"
          >
            View all →
          </Link>
        </div>
        <SpotlightCard>
          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No invoices yet.{" "}
              <Link
                href="/invoices/new"
                className="inline-flex min-h-10 items-center py-2 font-medium text-primary-soft-foreground underline sm:min-h-0 sm:py-0"
              >
                Create your first invoice
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y">
              {recentInvoices.map((invoice) => {
                const editHref = `/invoices/${invoice.id}/edit`;
                const printHref = `/invoices/${invoice.id}/print`;
                return (
                  <div
                    key={invoice.id}
                    onClick={() => router.push(editHref)}
                    className="group flex cursor-pointer items-center justify-between gap-4 px-4 py-3 text-sm transition-colors hover:bg-[var(--table-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-medium">
                        <span className="truncate">{invoice.invoiceNumber || "Unnumbered"}</span>
                        <span className="text-muted-foreground">·</span>
                        <span className="truncate text-muted-foreground">
                          {invoice.recipientName}
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground">{invoice.invoiceDate}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="font-medium">{formatINR(invoice.grandTotal)}</span>
                      <div
                        className="flex items-center gap-1 opacity-70 transition-opacity group-hover:opacity-100"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Button asChild variant="secondary" size="sm">
                          <Link href={editHref}>
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link href={printHref}>
                            <Printer className="h-3.5 w-3.5" />
                            Print
                          </Link>
                        </Button>
                        {canDelete && (
                          <DeleteInvoiceButton
                            invoiceId={invoice.id}
                            invoiceNumber={invoice.invoiceNumber}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SpotlightCard>
      </div>
    </div>
  );
}
