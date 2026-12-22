import Link from "next/link";
import { Suspense } from "react";
import { InvoicesTable } from "@/components/invoices/invoices-table";
import { TablePageSkeleton } from "@/components/shell/page-skeletons";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { listInvoices } from "@/services/invoice.service";
import { listRecipientOptions } from "@/services/recipient.service";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

async function InvoicesContent({ params }: { params: SearchParams }) {
  const ctx = await getTenantContext();
  const canDelete = hasRole(ctx.role, "ADMIN");

  const search = first(params.search);
  const recipientId = first(params.recipientId);
  const from = first(params.from);
  const to = first(params.to);
  const page = Math.max(1, Number(first(params.page) || 1));

  const [result, recipients] = await Promise.all([
    listInvoices(ctx, { search, recipientId, from, to, page, pageSize: 20 }),
    listRecipientOptions(ctx),
  ]);

  const filterValues: Record<string, string | number | undefined> = {
    search,
    recipientId,
    from,
    to,
  };

  function pageHref(nextPage: number): string {
    const query = new URLSearchParams();
    Object.entries(filterValues).forEach(([key, value]) => {
      if (value) {
        query.set(key, String(value));
      }
    });
    query.set("page", String(nextPage));
    return `/invoices?${query.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Invoices</h1>
          <p className="text-sm text-muted-foreground">Manage, edit, and print your invoices.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/tax-bill">Tax bill (Excel)</Link>
          </Button>
          <Button asChild>
            <Link href="/invoices/new">New invoice</Link>
          </Button>
        </div>
      </div>

      <form
        method="GET"
        className="grid gap-3 rounded-[12px] border border-border bg-card p-5 shadow-soft md:grid-cols-4"
      >
        <div className="space-y-2">
          <Label htmlFor="search">Search</Label>
          <Input id="search" name="search" defaultValue={search} placeholder="Number or recipient" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="recipientId">Recipient</Label>
          <select
            id="recipientId"
            name="recipientId"
            defaultValue={recipientId}
            className="flex h-11 w-full rounded-[8px] border border-input bg-card px-3 text-sm text-foreground transition-all duration-150 focus-visible:border-[1.5px] focus-visible:border-ring focus-visible:shadow-glow focus-visible:outline-none"
          >
            <option value="">All</option>
            {recipients.map((recipient) => (
              <option key={recipient.id} value={recipient.id}>
                {recipient.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="from">From</Label>
          <DatePickerInput id="from" name="from" defaultValue={from} placeholder="From date" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">To</Label>
          <DatePickerInput id="to" name="to" defaultValue={to} placeholder="To date" align="right" />
        </div>
        <div className="flex items-end gap-2 md:col-span-4">
          <Button type="submit">Apply filters</Button>
          <Button asChild variant="outline">
            <Link href="/invoices">Clear</Link>
          </Button>
        </div>
      </form>

      <InvoicesTable items={result.items} canDelete={canDelete} />

      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">
          Page {result.page} · {result.total} invoices
        </span>
        <div className="flex gap-2">
          {result.page > 1 ? (
            <Button asChild variant="outline">
              <Link href={pageHref(result.page - 1)}>Previous</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              Previous
            </Button>
          )}
          {result.page * result.pageSize < result.total ? (
            <Button asChild variant="outline">
              <Link href={pageHref(result.page + 1)}>Next</Link>
            </Button>
          ) : (
            <Button variant="outline" disabled>
              Next
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  return (
    <Suspense fallback={<TablePageSkeleton />}>
      <InvoicesContent params={params} />
    </Suspense>
  );
}
