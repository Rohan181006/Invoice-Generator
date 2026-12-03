import Link from "next/link";
import { ParticularsManager } from "@/components/recipients/particulars-manager";
import { RecipientForm } from "@/components/recipients/recipient-form";
import { Button } from "@/components/ui/button";
import { hasRole } from "@/lib/tenancy/types";
import { getTenantContext } from "@/lib/tenancy/context";
import { getRecipient } from "@/services/recipient.service";

export default async function RecipientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getTenantContext();
  const recipient = await getRecipient(ctx, id);
  const canEdit = hasRole(ctx.role, "STAFF");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{recipient.name}</h1>
          <p className="text-sm text-muted-foreground">
            GSTIN: {recipient.gstin || "Not provided"}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link href="/recipients">Back to recipients</Link>
        </Button>
      </div>
      <RecipientForm initialRecipient={recipient} />
      <ParticularsManager recipientId={recipient.id} canEdit={canEdit} />
    </div>
  );
}
