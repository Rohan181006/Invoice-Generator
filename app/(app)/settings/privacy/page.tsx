import Link from "next/link";
import { Suspense } from "react";
import { PrivacySettingsClient } from "@/components/settings/privacy-settings";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { getTenantContext } from "@/lib/tenancy/context";
import { getPrivacyDashboardState } from "@/services/privacy.service";

async function PrivacySettingsContent() {
  const ctx = await getTenantContext();
  const state = await getPrivacyDashboardState(ctx);
  return <PrivacySettingsClient initialState={state} />;
}

export default function PrivacySettingsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Privacy &amp; Data</h1>
          <p className="text-sm text-muted-foreground">
            Export your data, review accepted agreements, manage cookies, or delete your account.
          </p>
        </div>
        <nav aria-label="Settings sections" className="flex flex-wrap items-center gap-2">
          <Link
            href="/settings/company"
            className="inline-flex min-h-10 items-center rounded-full border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-heading"
          >
            Company
          </Link>
          <Link
            href="/settings/privacy"
            aria-current="page"
            className="inline-flex min-h-10 items-center rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary-soft-foreground"
          >
            Privacy &amp; Data
          </Link>
        </nav>
      </div>
      <Suspense fallback={<FormPageSkeleton />}>
        <PrivacySettingsContent />
      </Suspense>
    </div>
  );
}
