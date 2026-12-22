import Link from "next/link";
import { Suspense } from "react";
import { TablePageSkeleton } from "@/components/shell/page-skeletons";
import { TaxBillClient } from "@/components/tax-bill/tax-bill-client";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { getMonthlyTaxBill } from "@/services/tax-bill.service";

export const dynamic = "force-dynamic";

async function TaxBillContent() {
  const ctx = await getTenantContext();
  const now = new Date();
  const report = await getMonthlyTaxBill(ctx, {
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
  });
  return <TaxBillClient initialReport={report} />;
}

export default function TaxBillPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Monthly Tax Bill</h1>
          <p className="text-sm text-muted-foreground">
            Review monthly GST registers with auto-calculated GMR Warehouse Charges (18% of Menziz Charges, SAC 996713) and export to Excel.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/invoices">Back to invoices</Link>
        </Button>
      </div>
      <Suspense fallback={<TablePageSkeleton />}>
        <TaxBillContent />
      </Suspense>
    </div>
  );
}
