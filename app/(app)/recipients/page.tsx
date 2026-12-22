import Link from "next/link";
import { Suspense } from "react";
import { RecipientsTable } from "@/components/recipients/recipients-table";
import { TablePageSkeleton } from "@/components/shell/page-skeletons";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { listRecipients } from "@/services/recipient.service";

async function RecipientsContent() {
  const ctx = await getTenantContext();
  const initialData = await listRecipients(ctx, { page: 1, pageSize: 20 });
  return <RecipientsTable initialData={initialData} />;
}

export default function RecipientsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
            Recipients
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Customers, their particulars and invoice statements.
          </p>
        </div>
        <Button asChild>
          <Link href="/recipients/new">New recipient</Link>
        </Button>
      </div>
      <Suspense fallback={<TablePageSkeleton />}>
        <RecipientsContent />
      </Suspense>
    </div>
  );
}
