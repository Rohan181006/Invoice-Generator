import Link from "next/link";
import { PublicFooter } from "@/components/legal/public-footer";

const STEPS = [
  {
    number: "1",
    title: "Save common particulars",
    description: "Enter a charge and SAC once. Use the same particular for any recipient.",
  },
  {
    number: "2",
    title: "Prepare the invoice",
    description: "Choose a recipient, add shipment details and amounts, then review the live preview.",
  },
  {
    number: "3",
    title: "Download your records",
    description: "Get an invoice PDF or export the monthly GST report and recipient totals to Excel.",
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
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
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
              href="/sign-in"
              className="inline-flex min-h-11 items-center rounded-[8px] bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
            >
              Access workspace
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-background">
          <div className="mx-auto max-w-[1280px] px-4 pb-10 pt-10 sm:px-6 sm:pb-12 sm:pt-14">
            <h1 className="max-w-[1120px] font-display text-[40px] font-bold leading-[1.05] tracking-[-0.035em] text-heading sm:text-[56px] lg:text-[72px]">
              From shipment to GST invoice.
            </h1>
            <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg">
                Save your usual charges, build an invoice in INR, and see the GST and balance due
                before you print.
              </p>
              <Link
                href="/sign-in"
                className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-[8px] bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover sm:w-auto"
              >
                Access workspace
              </Link>
            </div>
            <div
              role="region"
              aria-label="Example tax invoice"
              className="mt-7 grid overflow-hidden rounded-[12px] border border-border bg-card lg:grid-cols-[minmax(0,2fr)_minmax(300px,0.95fr)]"
            >
              <div className="p-5 sm:p-7">
                <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-heading">Tax invoice</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Meridian Cargo Services to Deccan Trade House
                    </p>
                  </div>
                  <span className="hidden rounded-[6px] bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary-soft-foreground sm:inline-flex">
                    Example invoice
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {[
                    ["Menziz Charges", "SAC 996713", "₹15,000.00"],
                    ["Transport coordination", "SAC 996511", "₹6,000.00"],
                  ].map(([description, sac, amount]) => (
                    <div key={description} className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-semibold text-heading">{description}</p>
                        <p className="mt-0.5 text-sm text-muted-foreground">{sac}</p>
                      </div>
                      <span className="text-sm font-medium tabular-nums text-heading">{amount}</span>
                    </div>
                  ))}
                </div>
                <div className="space-y-3 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between gap-4 text-muted-foreground">
                    <span>Taxable subtotal</span>
                    <span className="tabular-nums text-heading">₹21,000.00</span>
                  </div>
                  <div className="flex justify-between gap-4 text-muted-foreground">
                    <span>CGST + SGST</span>
                    <span className="tabular-nums text-heading">₹3,780.00</span>
                  </div>
                </div>
              </div>
              <div className="bg-panel p-5 sm:p-7">
                <p className="text-sm font-semibold text-heading">Invoice total</p>
                <p className="mt-3 font-display text-[38px] font-bold leading-none tracking-tight text-heading sm:text-[44px]">
                  ₹24,780.00
                </p>
                <div className="mt-5 space-y-3 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between gap-4 text-muted-foreground">
                    <span>Advance paid</span>
                    <span className="tabular-nums text-heading">₹5,000.00</span>
                  </div>
                  <div className="flex justify-between gap-4 font-semibold text-heading">
                    <span>Balance due</span>
                    <span className="tabular-nums">₹19,780.00</span>
                  </div>
                  <p className="pt-1 text-xs text-muted-foreground">143&nbsp; | &nbsp;2026-27&nbsp; / &nbsp;08 Dec 2026</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border bg-card">
          <div className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-20">
            <div className="max-w-2xl">
              <h2 className="font-display text-[28px] font-bold leading-[34px] tracking-tight text-heading sm:text-[40px] sm:leading-[45px]">
                From saved charges to finished records
              </h2>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {STEPS.map((step) => {
                return (
                  <div key={step.number} className="border-t border-border pt-3">
                    <span className="font-display text-xl font-semibold text-primary">{step.number}</span>
                    <h3 className="mt-2 font-display text-base font-bold text-heading">{step.title}</h3>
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
