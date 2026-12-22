"use client";

import { ChevronRight, FilePlus2, Menu, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  invoices: "Invoices",
  new: "New invoice",
  recipients: "Recipients",
  particulars: "Particulars",
  settings: "Settings",
  company: "Company",
  privacy: "Privacy & data",
  "tax-bill": "Reports",
  onboarding: "Company setup",
  edit: "Edit invoice",
};

const ROUTE_ALIASES: Record<string, string> = {
  "/settings": "/settings/company",
};

function breadcrumbFor(pathname: string): Array<{ label: string; href?: string }> {
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: Array<{ label: string; href?: string }> = [{ label: "Workspace", href: "/dashboard" }];
  let href = "";
  segments.forEach((segment, index) => {
    href += `/${segment}`;
    const isId = /^[0-9a-f]{24}$/i.test(segment);
    const label = isId
      ? index > 0 && segments[index - 1] === "recipients"
        ? "Recipient"
        : segment === segments[segments.length - 1] && segments.includes("edit")
          ? "Edit invoice"
          : "Invoice"
      : SEGMENT_LABELS[segment] ?? segment;
    crumbs.push({
      label,
      href: index === segments.length - 1 ? undefined : (ROUTE_ALIASES[href] ?? href),
    });
  });
  return crumbs;
}

export function Topbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const crumbs = breadcrumbFor(pathname);

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = search.trim();
    router.push(trimmed ? `/invoices?search=${encodeURIComponent(trimmed)}` : "/invoices");
  }

  return (
    <header className="no-print relative z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-4 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border border-border bg-card text-foreground transition-colors hover:bg-muted md:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 text-sm sm:flex">
          {crumbs.map((crumb, index) => (
            <span key={`${crumb.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              {crumb.href ? (
                <Link
                  href={crumb.href}
                  className="truncate text-muted-foreground transition-colors hover:text-heading"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="truncate font-semibold text-heading">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>

        <form onSubmit={handleSearch} className="relative ml-auto hidden w-full max-w-[220px] lg:block">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search invoices"
            aria-label="Search invoices"
            className="h-10 w-full rounded-[8px] border border-border bg-background pl-9 pr-3 text-sm text-foreground transition-all duration-150 placeholder:text-placeholder focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none"
          />
        </form>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <Button asChild size="default">
          <Link href="/invoices/new">
            <FilePlus2 className="h-4 w-4" />
            <span>New invoice</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
