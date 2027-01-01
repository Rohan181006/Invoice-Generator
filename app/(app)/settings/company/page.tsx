import Link from "next/link";
import { Suspense } from "react";
import { CompanyProfileForm } from "@/components/company/company-profile-form";
import { DriveConnectionCard } from "@/components/settings/drive-connection-card";
import { EmployeeAccessCard } from "@/components/settings/employee-access-card";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { connectToDatabase } from "@/lib/db/mongoose";
import { UserModel } from "@/models/user.model";
import { listEmployeeAccess } from "@/services/access.service";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getCompanyProfile } from "@/services/company.service";

async function CompanySettingsContent() {
  const ctx = await getTenantContext();
  const profile = await getCompanyProfile(ctx);
  const canManage = hasRole(ctx.role, "ADMIN");
  await connectToDatabase();
  const user = await UserModel.findById(ctx.userId).select("googleId").lean();
  return (
    <>
      <CompanyProfileForm initialProfile={profile} canEdit={canManage} />
      <DriveConnectionCard canManage={canManage} />
      {canManage && <EmployeeAccessCard initialAccess={await listEmployeeAccess(ctx)} />}
      {!googleOnlyEnabled() && !user?.googleId && (
        <Link href="/link-google" className="inline-flex rounded border border-border px-4 py-3 font-semibold">
          Link your Google sign-in
        </Link>
      )}
    </>
  );
}

export default function CompanySettingsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Company settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage the profile, bank accounts and branding used on invoices.
          </p>
        </div>
        <nav aria-label="Settings sections" className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings/company"
            aria-current="page"
            className="inline-flex min-h-11 items-center rounded-[8px] bg-primary-soft px-4 py-2 text-sm font-semibold text-primary-soft-foreground"
          >
            Company
          </Link>
          <Link
            href="/settings/privacy"
            className="inline-flex min-h-11 items-center rounded-[8px] border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-heading"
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
