"use client";

import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Circle,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  ListChecks,
  Pencil,
  Printer,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { InvoiceNumberSetupDialog } from "@/components/dashboard/invoice-number-setup-dialog";
import { DeleteInvoiceButton } from "@/components/invoices/delete-invoice-button";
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
  workspaceParticularCount: number;
  highCourtCity: string;
  invoiceNumberSetupPending: boolean;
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
    href: "/particulars",
    title: "Shared particulars",
    description: "Manage reusable descriptions, SAC and tax defaults",
    icon: ListChecks,
  },
  {
    href: "/tax-bill",
    title: "Monthly tax bill",
    description: "Review auto-calculated GMR Warehouse Charges and export Excel register",
    icon: FileSpreadsheet,
  },
];

function statusBadgeClass(invoice: InvoiceSummary): string {
  if (invoice.status === "FINAL") {
    return "bg-status-final-bg text-status-final";
  }
  return "bg-status-draft-bg text-status-draft";
}

export function InteractiveDashboard({
  companyName,
  onboardingCompleted,
  role,
  canDelete,
  invoiceCount,
  recipientCount,
  workspaceParticularCount,
  highCourtCity,
  invoiceNumberSetupPending,
  recentInvoices,
}: Props) {
  const router = useRouter();

  const checklist = [
    {
      label: "Add High Court city in Company settings",
      done: Boolean(highCourtCity.trim()),
      href: "/settings/company",
    },
    {
      label: "Add your shared particulars",
      done: workspaceParticularCount > 0,
      href: "/particulars",
    },
    {
      label: "Add a recipient",
      done: recipientCount > 0,
      href: "/recipients/new",
    },
    {
      label: "Set your invoice numbering",
      done: !invoiceNumberSetupPending,
      href: "/settings/company",
    },
    {
      label: "Create your first invoice",
      done: invoiceCount > 0,
      href: "/invoices/new",
    },
  ];
  const showChecklist = checklist.some((item) => !item.done);

  return (
    <div className="space-y-8">
      <InvoiceNumberSetupDialog
        pending={invoiceNumberSetupPending}
        isOwner={role === "OWNER"}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-muted-foreground">{companyName}</p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
            Welcome to your workspace
          </h1>
          <p className="mt-1 text-sm leading-[22px] text-muted-foreground">
            Build GST invoices from shipments, reuse shared particulars, and keep every recipient
            statement in one place.
          </p>
        </div>
        <Button asChild className="group">
          <Link href="/invoices/new">
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            New invoice
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </Button>
      </div>

      {!highCourtCity.trim() && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-status-unpaid bg-status-unpaid-bg px-4 py-3"
        >
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-status-unpaid" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-status-unpaid">Company settings task</p>
              <p className="text-sm text-status-unpaid">
                Add your High Court city. New drafts cannot be printed or downloaded until it is
                saved.
              </p>
            </div>
          </div>
          <Button asChild variant="outline">
            <Link href="/settings/company">Open Company settings</Link>
          </Button>
        </div>
      )}

      {onboardingCompleted && workspaceParticularCount === 0 && (
        <section className="flex flex-wrap items-center justify-between gap-5 rounded-[12px] bg-rail p-5 text-rail-foreground sm:p-6">
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-brand-mark text-brand-mark-foreground">
              <ListChecks className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-[22px] font-bold leading-[28px] text-rail-foreground">
                Add your shared particulars
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-[22px] text-rail-foreground/80">
                Save the line items you bill for. Description, SAC code and tax defaults are shared
                across invoices, while amounts are entered per invoice.
              </p>
            </div>
          </div>
          <Button asChild>
            <Link href="/particulars">
              Add particulars
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/invoices" className="rounded-[12px] border border-border bg-card p-5 shadow-soft transition-colors hover:border-[var(--strong)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Invoices
            </p>
            <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-[30px] font-bold leading-[37px] text-heading">
            {invoiceCount}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">View, edit, print and download</p>
        </Link>
        <Link href="/recipients" className="rounded-[12px] border border-border bg-card p-5 shadow-soft transition-colors hover:border-[var(--strong)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Recipients
            </p>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-[30px] font-bold leading-[37px] text-heading">
            {recipientCount}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">Customers and statements</p>
        </Link>
        <Link href="/particulars" className="rounded-[12px] border border-border bg-card p-5 shadow-soft transition-colors hover:border-[var(--strong)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Shared particulars
            </p>
            <ListChecks className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-3 font-display text-[30px] font-bold leading-[37px] text-heading">
            {workspaceParticularCount}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">Reusable catalogue items</p>
        </Link>
        <Link
          href={onboardingCompleted ? "/settings/company" : "/onboarding"}
          className="rounded-[12px] border border-border bg-card p-5 shadow-soft transition-colors hover:border-[var(--strong)]"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              Company profile
            </p>
            <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-3 truncate font-display text-lg font-bold leading-[24px] text-heading">
            {companyName}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {onboardingCompleted ? "Profile configured" : "Complete company setup"}
          </p>
        </Link>
      </div>

      {showChecklist && (
        <section className="rounded-[12px] border border-border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
                Your first invoice
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Finish these steps to create and print your first GST invoice.
              </p>
            </div>
            <p className="font-data text-sm text-muted-foreground">
              {checklist.filter((item) => item.done).length} of {checklist.length} done
            </p>
          </div>
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {checklist.map((item) => (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-[8px] border border-border bg-subtle-surface px-3 py-2.5 text-sm transition-colors hover:bg-muted"
                >
                  <span className="flex items-center gap-2.5">
                    {item.done ? (
                      <CheckCircle2
                        className="h-5 w-5 shrink-0 text-status-paid"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle
                        className="h-5 w-5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span className={item.done ? "text-muted-foreground line-through" : "text-foreground"}>
                      {item.label}
                    </span>
                  </span>
                  {!item.done && (
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {quickActions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="group rounded-[12px] border border-border bg-card p-4 shadow-soft transition-colors hover:border-[var(--strong)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-[8px] bg-primary-soft p-2.5 text-primary-soft-foreground">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-3 text-sm font-semibold text-heading">{action.title}</div>
                <p className="mt-1 text-[13px] leading-[19px] text-muted-foreground">
                  {action.description}
                </p>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
            Recent invoices
          </h2>
          <Link
            href="/invoices"
            className="inline-flex min-h-10 items-center text-[13px] font-semibold text-primary hover:underline sm:min-h-0"
          >
            View all
          </Link>
        </div>
        <div className="overflow-hidden rounded-[12px] border border-border bg-card shadow-soft">
          {recentInvoices.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No invoices yet.{" "}
              <Link
                href="/invoices/new"
                className="inline-flex min-h-10 items-center font-semibold text-primary underline sm:min-h-0"
              >
                Create your first invoice
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y divide-border">
              {recentInvoices.map((invoice) => {
                const editHref = `/invoices/${invoice.id}/edit`;
                const printHref = `/invoices/${invoice.id}/print`;
                return (
                  <div
                    key={invoice.id}
                    onClick={() => router.push(editHref)}
                    className="group flex cursor-pointer flex-wrap items-center justify-between gap-4 px-4 py-3 text-sm transition-colors hover:bg-[var(--table-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-heading">
                        <span className="truncate">{invoice.invoiceNumber || "Unnumbered"}</span>
                        <span
                          className={`rounded-[6px] px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(invoice)}`}
                        >
                          {invoice.status === "FINAL" ? "Final" : "Draft"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[13px] text-muted-foreground">
                        {invoice.recipientName} · {invoice.invoiceDate}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-3">
                      <span className="font-data font-semibold text-heading">
                        {formatINR(invoice.grandTotal)}
                      </span>
                      <div
                        className="flex items-center gap-1 opacity-80 transition-opacity group-hover:opacity-100"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Button asChild variant="secondary" size="sm">
                          <Link href={editHref}>
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link href={printHref}>
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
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
        </div>
      </div>
    </div>
  );
}
