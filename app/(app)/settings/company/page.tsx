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
      <div>
        <h1 className="text-2xl font-semibold">Company settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage the profile, bank accounts and branding used on invoices.
        </p>
      </div>
      <Suspense fallback={<FormPageSkeleton />}>
        <CompanySettingsContent />
      </Suspense>
    </div>
  );
}
