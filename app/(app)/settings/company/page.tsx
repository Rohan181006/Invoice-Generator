import Link from "next/link";
import { Suspense } from "react";
import { CompanyProfileForm } from "@/components/company/company-profile-form";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getCompanyProfile } from "@/services/company.service";

async function CompanySettingsContent() {
  const ctx = await getTenantContext();
  const profile = await getCompanyProfile(ctx);
  return <CompanyProfileForm initialProfile={profile} canEdit={hasRole(ctx.role, "ADMIN")} />;
}

export default function CompanySettingsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Company settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage the profile, bank accounts and branding used on invoices.
          </p>
        </div>
        <nav aria-label="Settings sections" className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings/company"
            aria-current="page"
            className="inline-flex min-h-10 items-center rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary-soft-foreground"
          >
            Company
          </Link>
          <Link
            href="/settings/privacy"
            className="inline-flex min-h-10 items-center rounded-full border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-heading"
          >
            Privacy &amp; Data
          </Link>
        </nav>
      </div>
      <Suspense fallback={<FormPageSkeleton />}>
        <CompanySettingsContent />
      </Suspense>
    </div>
  );
}
