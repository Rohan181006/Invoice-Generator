"use client";

import { FilePlus2, Menu, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function Topbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const router = useRouter();
  const [search, setSearch] = useState("");

  function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = search.trim();
    router.push(trimmed ? `/invoices?search=${encodeURIComponent(trimmed)}` : "/invoices");
  }

  return (
    <header className="no-print relative z-20 flex h-[60px] shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-4 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted md:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <form onSubmit={handleSearch} className="relative w-full max-w-xs sm:max-w-sm">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search"
            aria-label="Search invoices"
            className="h-10 w-full rounded-full border border-border bg-card pl-10 pr-4 text-sm text-foreground transition-all duration-150 placeholder:text-placeholder focus:border-[1.5px] focus:border-ring focus:shadow-glow focus:outline-none"
          />
        </form>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <Button asChild variant="gradient" size="default">
          <Link href="/invoices/new">
            <FilePlus2 className="h-4 w-4" />
            <span>New Invoice</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
