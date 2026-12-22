import Link from "next/link";
import { ParticularsManager } from "@/components/recipients/particulars-manager";
import { RecipientForm } from "@/components/recipients/recipient-form";
import { RecipientStatisticsPanel } from "@/components/recipients/recipient-statistics-panel";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getRecipientStatistics } from "@/services/recipient-statistics.service";
import { getRecipient } from "@/services/recipient.service";

export default async function RecipientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getTenantContext();
  const [recipient, statistics] = await Promise.all([
    getRecipient(ctx, id),
    getRecipientStatistics(ctx, id),
  ]);
  const canEdit = hasRole(ctx.role, "STAFF");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
            Recipient
          </p>
          <h1 className="mt-1 font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
            {recipient.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            GSTIN: {recipient.gstin || "Not provided"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/particulars">Shared particulars</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/recipients">Back to recipients</Link>
          </Button>
        </div>
      </div>

      <RecipientStatisticsPanel statistics={statistics} />

      <section className="space-y-4">
        <div>
          <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
            Recipient details
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Billing address and GST details used on invoices.
          </p>
        </div>
        <RecipientForm initialRecipient={recipient} />
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="font-display text-[22px] font-bold leading-[28px] text-heading">
            Saved particulars
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Recipient-specific choices available while editing invoices.
          </p>
        </div>
        <ParticularsManager recipientId={recipient.id} canEdit={canEdit} />
      </section>
    </div>
  );
}
