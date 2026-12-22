import { ArrowRight, CheckCircle2, FileText, ListChecks, Printer } from "lucide-react";
import Link from "next/link";
import { PublicFooter } from "@/components/legal/public-footer";

const STEPS = [
  {
    number: "01",
    title: "Add recipient & shipment",
    description:
      "Save GSTIN, address and shipment details once. The GST type is calculated for you.",
    icon: FileText,
  },
  {
    number: "02",
    title: "Pick shared particulars",
    description:
      "Reuse your workspace catalogue with SAC codes and tax defaults. Enter amounts per invoice.",
    icon: ListChecks,
  },
  {
    number: "03",
    title: "Review and share",
    description:
      "Check the fixed jurisdiction sentence and live preview, then print or download a clean PDF.",
    icon: Printer,
  },
];

function BrandMark() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-brand-mark text-brand-mark-foreground">
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
        <path d="M12 2L14.5 7.5L12 10L9.5 7.5L12 2ZM12 14L14.5 16.5L12 22L9.5 16.5L12 14ZM2 12L7.5 9.5L10 12L7.5 14.5L2 12ZM14 12L16.5 9.5L22 12L16.5 14.5L14 12Z" />
      </svg>
    </span>
  );
}

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="no-print sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <BrandMark />
            <span className="font-display text-base font-bold tracking-tight text-heading">
              Invoice Studio
            </span>
          </Link>

          <nav aria-label="Public navigation" className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/legal"
              className="hidden min-h-11 items-center rounded-[8px] px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-heading sm:inline-flex"
            >
              Legal center
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex min-h-11 items-center rounded-[8px] px-3 text-sm font-semibold text-heading transition-colors hover:bg-muted"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex min-h-11 items-center rounded-[8px] bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
            >
              Create account
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:py-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-[8px] bg-primary-soft px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-primary-soft-foreground">
                GST invoicing for freight teams
              </p>
              <h1 className="mt-5 font-display text-[42px] font-bold leading-[1.05] tracking-[-0.03em] text-heading sm:text-[56px] lg:text-[72px] lg:leading-[76px]">
                From shipment to GST invoice.
              </h1>
              <p className="mt-5 max-w-xl text-[17px] leading-[27px] text-muted-foreground sm:text-lg">
                Build accurate tax invoices from shipment details, reuse shared particulars, and
                print or download a clean PDF without re-entering a thing.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/sign-up"
                  className="inline-flex min-h-12 items-center gap-2 rounded-[8px] bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
                >
                  Create account
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/sign-in"
                  className="inline-flex min-h-12 items-center rounded-[8px] border border-input bg-card px-6 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  Sign in
                </Link>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
                {["A4-ready print layout", "Per-recipient statements", "Shared particulars catalogue"].map(
                  (item) => (
                    <li key={item} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-status-paid" aria-hidden="true" />
                      {item}
                    </li>
                  ),
                )}
              </ul>
            </div>

            <div className="relative">
              <div className="bg-specimen-grid absolute -inset-4 -z-10 rounded-[24px] opacity-70" aria-hidden="true" />
              <div className="rounded-[12px] border border-border bg-card p-5 shadow-popover sm:p-6">
                <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Tax invoice
                    </p>
                    <p className="mt-1 font-display text-lg font-bold text-heading">INV/2026-27/0143</p>
                    <p className="text-xs text-muted-foreground">22 Dec 2026</p>
                  </div>
                  <span className="rounded-[8px] bg-status-draft-bg px-2.5 py-1 text-xs font-semibold text-status-draft">
                    Draft preview
                  </span>
                </div>

                <div className="grid gap-3 py-4 sm:grid-cols-2">
                  <div className="rounded-[8px] bg-panel p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Billed to
                    </p>
                    <p className="mt-1 text-sm font-semibold text-heading">Alpha Freight Pvt Ltd</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">GSTIN 27AABCA1234F1Z5</p>
                  </div>
                  <div className="rounded-[8px] bg-panel p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Supply
                    </p>
                    <p className="mt-1 text-sm font-semibold text-heading">Intra-state</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">CGST + SGST · Mumbai</p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-4 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">Clearance charges</span>
                    <span className="font-medium text-heading">₹18,000.00</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">GMR warehouse charges</span>
                    <span className="font-medium text-heading">₹3,240.00</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-muted-foreground">CGST + SGST</span>
                    <span className="font-medium text-heading">₹3,540.00</span>
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-border pt-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="text-sm font-semibold text-heading">Grand total</span>
                    <span className="font-display text-[30px] font-bold leading-none tracking-tight text-heading sm:text-[42px] sm:leading-[47px]">
                      ₹24,780.00
                    </span>
                  </div>
                  <div className="flex justify-between text-sm text-muted-foreground">
                    <span>Advance paid</span>
                    <span className="font-data font-medium text-heading">₹5,000.00</span>
                  </div>
                  <div className="flex justify-between rounded-[8px] bg-receipt px-3 py-2 text-sm font-semibold text-receipt-foreground">
                    <span>Balance due</span>
                    <span className="font-data">₹19,780.00</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-card">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
                Three clear steps
              </p>
              <h2 className="mt-2 font-display text-[28px] font-bold leading-[34px] tracking-tight text-heading sm:text-[40px] sm:leading-[45px]">
                Every invoice follows one reliable flow.
              </h2>
              <p className="mt-3 text-[17px] leading-[27px] text-muted-foreground">
                Required shipment and GST details come first, so amounts and tax stay accurate from
                the start.
              </p>
            </div>

            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.number}
                    className="rounded-[12px] border border-border bg-background p-6"
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-primary-soft text-primary-soft-foreground">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="font-data text-sm font-semibold text-muted-foreground">
                        {step.number}
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-xl font-bold text-heading">{step.title}</h3>
                    <p className="mt-2 text-sm leading-[22px] text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
