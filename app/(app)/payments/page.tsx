import { PaymentsWorkspace } from "@/components/payments/payments-workspace";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getPaymentPageData } from "@/services/payment.service";
import { listRecipientOptions } from "@/services/recipient.service";

type SearchParams = Promise<{ recipientId?: string | string[] }>;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function PaymentsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await getTenantContext();
  const params = await searchParams;
  const recipientId = first(params.recipientId);
  const [recipients, data] = await Promise.all([
    listRecipientOptions(ctx),
    recipientId ? getPaymentPageData(ctx, recipientId) : Promise.resolve(null),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">
          Payments
        </h1>
        <p className="text-sm text-muted-foreground">
          Record recipient receipts, allocate invoices, and manage credit.
        </p>
      </div>
      {!hasRole(ctx.role, "ADMIN") && (
        <p className="rounded-lg border border-border bg-panel p-3 text-sm text-muted-foreground">
          Payment status and receipt history are read-only for your role.
        </p>
      )}
      <PaymentsWorkspace
        recipients={recipients}
        initialRecipientId={recipientId}
        initialData={data}
        canManage={hasRole(ctx.role, "ADMIN")}
      />
    </div>
  );
}
