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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Recipients</h1>
          <p className="text-sm text-muted-foreground">Customers and their saved particulars.</p>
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
