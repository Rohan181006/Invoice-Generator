"use client";

import {
  BarChart3,
  ChevronDown,
  CreditCard,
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
import { usePathname } from "next/navigation";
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
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-brand-mark text-brand-mark-foreground">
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

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: typeof LayoutGrid;
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      style={
        active
          ? {
              background: "var(--selected)",
              color: "var(--selected-foreground)",
              borderColor: "var(--selected-border)",
            }
          : undefined
      }
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-[8px] border px-3 py-2.5 text-sm transition-all duration-150",
        active
          ? "font-semibold"
          : "border-transparent text-sidebar-foreground/80 hover:bg-white/5 hover:text-sidebar-foreground",
      )}
    >
      <Icon
        className="h-[18px] w-[18px] shrink-0"
        style={active ? { color: "var(--selected-text)" } : undefined}
        strokeWidth={active ? 2 : 1.75}
      />
      <span>{label}</span>
    </Link>
  );
}

export function Sidebar({
  companyName,
  onboardingCompleted,
  canManageCompany,
  mobileOpen,
  onMobileClose,
}: SidebarProps) {
  const pathname = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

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
      label: "Payments",
      href: "/payments",
      icon: CreditCard,
      active: pathname.startsWith("/payments"),
    },
    {
      label: "Recipients",
      href: "/recipients",
      icon: Users,
      active: pathname.startsWith("/recipients"),
    },
    {
      label: "Particulars",
      href: "/particulars",
      icon: ListChecks,
      active: pathname.startsWith("/particulars"),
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
    <aside className="flex h-full w-[224px] flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5" onClick={onMobileClose}>
          <BrandMark />
          <span className="font-display text-[15px] font-bold tracking-tight text-sidebar-foreground">
            Invoice Studio
          </span>
        </Link>
        <button
          type="button"
          onClick={onMobileClose}
          aria-label="Close navigation menu"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] text-sidebar-muted hover:bg-white/10 md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative px-3 pb-3">
        <button
          type="button"
          onClick={() => setAccountOpen((open) => !open)}
          aria-expanded={accountOpen}
          className="flex w-full items-center justify-between gap-2 rounded-[8px] border border-white/10 bg-white/[0.04] p-2.5 text-left transition-colors hover:bg-white/[0.08]"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-white/10 text-[11px] font-semibold text-sidebar-foreground">
              {initials(companyName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold text-sidebar-foreground">
                {companyName}
              </span>
              <span className="block truncate text-[11px] text-sidebar-muted">
                Business account
              </span>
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
          <div className="absolute left-3 right-3 z-40 mt-1 space-y-1 rounded-[8px] border border-border bg-card p-1.5 text-foreground shadow-popover">
            <Link
              href="/settings/company"
              onClick={() => {
                setAccountOpen(false);
                onMobileClose();
              }}
              className="flex min-h-10 items-center gap-2 rounded-[6px] px-2.5 py-2 text-xs font-medium hover:bg-muted"
            >
              <Settings className="h-3.5 w-3.5" />
              Company settings
            </Link>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/sign-in" })}
              className="flex min-h-10 w-full items-center gap-2 rounded-[6px] px-2.5 py-2 text-left text-xs font-medium text-destructive hover:bg-muted"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted">
            Workspace
          </div>
          {mainMenu.map((item) => (
            <NavLink
              key={item.label}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={item.active}
              onNavigate={onMobileClose}
            />
          ))}
        </div>

        <div className="space-y-1">
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-sidebar-muted">
            Preferences
          </div>
          {preferenceMenu.map((item) => (
            <NavLink
              key={item.label}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={item.active}
              onNavigate={onMobileClose}
            />
          ))}
          <button
            type="button"
            onClick={() => {
              onMobileClose();
              setHelpOpen(true);
            }}
            className="flex min-h-11 w-full items-center gap-3 rounded-[8px] border border-transparent px-3 py-2.5 text-left text-sm text-sidebar-foreground/80 transition-colors hover:bg-white/5 hover:text-sidebar-foreground"
          >
            <HelpCircle className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
            <span>Help center</span>
          </button>
        </div>
      </nav>

      <div className="border-t border-sidebar-border px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2.5 text-[13px] font-medium text-sidebar-foreground">
            <Moon className="h-4 w-4 text-sidebar-muted" strokeWidth={1.75} />
            <span>Dark mode</span>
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
      <div className="no-print hidden h-screen shrink-0 md:sticky md:top-0 md:z-30 md:block">
        {content}
      </div>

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
