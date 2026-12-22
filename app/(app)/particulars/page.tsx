import { WorkspaceParticularsManager } from "@/components/particulars/workspace-particulars-manager";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";

export default async function ParticularsPage() {
  const ctx = await getTenantContext();
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
            Shared catalogue
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
            Particulars
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-[22px] text-muted-foreground">
            Reusable line items for your workspace. Description, SAC and default tax rates are
            shared; every invoice keeps its own amount.
          </p>
        </div>
      </div>
      <WorkspaceParticularsManager canEdit={hasRole(ctx.role, "STAFF")} />
    </div>
  );
}
