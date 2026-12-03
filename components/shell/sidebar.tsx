"use client";

import {
  BarChart3,
  ChevronDown,
  FileText,
  HelpCircle,
  LayoutGrid,
  ListChecks,
  LogOut,
  Moon,
  Settings,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { signOut } from "next-auth/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const LazyHelpCenterDialog = dynamic(
  () => import("@/components/shell/help-center-dialog").then((m) => m.HelpCenterDialog),
  { ssr: false },
);

type SidebarProps = {
  companyName: string;
  onboardingCompleted: boolean;
  canManageCompany: boolean;
  mobileOpen: boolean;
  onMobileClose: () => void;
};

function BrandMark() {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-coral-fill text-coral-fill-foreground shadow-soft">
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
        <path d="M12 2L14.5 7.5L12 10L9.5 7.5L12 2ZM12 14L14.5 16.5L12 22L9.5 16.5L12 14ZM2 12L7.5 9.5L10 12L7.5 14.5L2 12ZM14 12L16.5 9.5L22 12L16.5 14.5L14 12Z" />
      </svg>
    </span>
  );
}

function initials(name: string): string {
  const [a, b] = name.trim().split(/\s+/).filter(Boolean);
  if (!a) {
    return "BA";
  }
  if (!b) {
    return a.slice(0, 2).toUpperCase();
  }
  return `${a[0] ?? ""}${b[0] ?? ""}`.toUpperCase();
}

export function Sidebar({
  companyName,
  onboardingCompleted,
  canManageCompany,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const isParticularsView =
    pathname.startsWith("/recipients") && searchParams.get("view") === "particulars";

  const mainMenu = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: LayoutGrid,
      active: pathname === "/dashboard",
    },
    {
      label: "Invoices",
      href: "/invoices",
      icon: FileText,
      active: pathname.startsWith("/invoices"),
    },
    {
      label: "Recipients",
      href: "/recipients",
      icon: Users,
      active: pathname.startsWith("/recipients") && !isParticularsView,
    },
    {
      label: "Particulars",
      href: "/recipients?view=particulars",
      icon: ListChecks,
      active: isParticularsView,
    },
    {
      label: "Reports",
      href: "/tax-bill",
      icon: BarChart3,
      active: pathname.startsWith("/tax-bill"),
    },
  ];

  const preferenceMenu = [
    ...(!onboardingCompleted && canManageCompany
      ? [
          {
            label: "Company Setup",
            href: "/onboarding",
            icon: Sparkles,
            active: pathname.startsWith("/onboarding"),
          },
        ]
      : []),
    {
      label: "Settings",
      href: "/settings/company",
      icon: Settings,
      active: pathname === "/settings/company",
    },
    {
      label: "Privacy & Data",
      href: "/settings/privacy",
      icon: FileText,
      active: pathname.startsWith("/settings/privacy"),
    },
  ];

  const content = (
    <aside className="flex h-full w-[285px] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* Logo */}
      <div className="flex h-[60px] items-center justify-between px-5">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onMobileClose}>
          <BrandMark />
          <span className="text-base font-semibold tracking-tight text-heading">Invoice SaaS</span>
        </Link>
        <button
          type="button"
          onClick={onMobileClose}
          aria-label="Close navigation menu"
          className="flex h-8 w-8 items-center justify-center rounded-full text-sidebar-muted hover:bg-muted md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Company / Account Switcher Card */}
      <div className="relative px-4 pb-4 pt-1">
        <button
          type="button"
          onClick={() => setAccountOpen((open) => !open)}
          aria-expanded={accountOpen}
          className="flex w-full items-center justify-between gap-3 rounded-[14px] border border-border bg-card p-3 text-left shadow-soft transition-all duration-150 hover:bg-muted/40"
        >
          <span className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">
              {initials(companyName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-heading">
                {companyName}
              </span>
              <span className="block truncate text-xs text-sidebar-muted">Business Account</span>
            </span>
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-sidebar-muted transition-transform duration-150",
              accountOpen && "rotate-180",
            )}
          />
        </button>

        {accountOpen && (
          <div className="mt-2 space-y-1 rounded-[14px] border border-border bg-card p-1.5 shadow-popover">
            <Link
              href="/settings/company"
              onClick={() => {
                setAccountOpen(false);
                onMobileClose();
              }}
              className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
            >
              <Settings className="h-3.5 w-3.5" />
              Company settings
            </Link>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/sign-in" })}
              className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-xs font-medium text-destructive hover:bg-primary-soft/40"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-4 py-2">
        <div className="space-y-1.5">
          <div className="px-3 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
            Main Menu
          </div>
          <div className="space-y-1">
            {mainMenu.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onMobileClose}
                  aria-current={item.active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-full border px-3.5 py-2.5 text-sm transition-all duration-150",
                    item.active
                      ? "border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] font-semibold text-juniper shadow-soft"
                      : "border-transparent text-sidebar-muted hover:bg-muted/60 hover:text-sidebar-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-5 w-5 shrink-0",
                      item.active ? "fill-coral-fill text-juniper" : "text-sidebar-muted",
                    )}
                    strokeWidth={item.active ? 2 : 1.75}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="px-3 text-[11px] font-medium uppercase tracking-wider text-sidebar-muted">
            Preference
          </div>
          <div className="space-y-1">
            {preferenceMenu.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onMobileClose}
                  aria-current={item.active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-full border px-3.5 py-2.5 text-sm transition-all duration-150",
                    item.active
                      ? "border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] font-semibold text-juniper shadow-soft"
                      : "border-transparent text-sidebar-muted hover:bg-muted/60 hover:text-sidebar-foreground",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-5 w-5 shrink-0",
                      item.active ? "fill-coral-fill text-juniper" : "text-sidebar-muted",
                    )}
                    strokeWidth={item.active ? 2 : 1.75}
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                onMobileClose();
                setHelpOpen(true);
              }}
              className="flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-left text-sm text-sidebar-muted transition-all duration-150 hover:bg-muted/60 hover:text-sidebar-foreground"
            >
              <HelpCircle className="h-5 w-5 shrink-0 text-sidebar-muted" strokeWidth={1.75} />
              <span>Help Center</span>
            </button>
          </div>
        </div>
      </nav>

      {/* Pinned Dark Mode Row */}
      <div className="border-t border-sidebar-border px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-3 text-sm font-medium text-sidebar-foreground">
            <Moon className="h-5 w-5 text-sidebar-muted" strokeWidth={1.75} />
            <span>Dark Mode</span>
          </span>
          <Switch
            aria-label="Toggle dark mode"
            checked={mounted && resolvedTheme === "dark"}
            onCheckedChange={(checked) => setTheme(checked ? "dark" : "light")}
          />
        </div>
      </div>

      {helpOpen && <LazyHelpCenterDialog open={helpOpen} onOpenChange={setHelpOpen} />}
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="no-print hidden h-screen shrink-0 md:sticky md:top-0 md:z-30 md:block">
        {content}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-[90] flex md:hidden">
          <div
            className="fixed inset-0 bg-[var(--scrim)] backdrop-blur-[1px]"
            onClick={onMobileClose}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
