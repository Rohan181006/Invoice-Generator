import { Suspense } from "react";
import { InteractiveDashboard } from "@/components/dashboard/interactive-dashboard";
import { DashboardSkeleton } from "@/components/shell/page-skeletons";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getDashboardSummary } from "@/services/dashboard.service";

async function DashboardContent() {
  const ctx = await getTenantContext();
  const summary = await getDashboardSummary(ctx);

  return (
    <InteractiveDashboard
      companyName={summary.companyName}
      onboardingCompleted={summary.onboardingCompleted}
      role={ctx.role}
      canDelete={hasRole(ctx.role, "ADMIN")}
      invoiceCount={summary.invoiceCount}
      recipientCount={summary.recipientCount}
      workspaceParticularCount={summary.workspaceParticularCount}
      highCourtCity={summary.highCourtCity}
      invoiceNumberSetupPending={summary.invoiceNumberSetupPending}
      recentInvoices={summary.recentInvoices}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
