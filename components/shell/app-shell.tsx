"use client";

import { Suspense, useState } from "react";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";

export function AppShell({
  companyName,
  onboardingCompleted,
  canManageCompany,
  internalOnly = false,
  children,
}: {
  companyName: string;
  onboardingCompleted: boolean;
  canManageCompany: boolean;
  internalOnly?: boolean;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background text-foreground print:block">
      <Suspense fallback={null}>
        <Sidebar
          companyName={companyName}
          onboardingCompleted={onboardingCompleted}
          canManageCompany={canManageCompany}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 bg-background print:p-0">{children}</main>
        {internalOnly && (
          <footer className="no-print border-t border-border px-4 py-2 text-center text-xs text-muted-foreground sm:px-6">
            Internal use only
          </footer>
        )}
      </div>
    </div>
  );
}
