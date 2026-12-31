import Link from "next/link";
import { Suspense } from "react";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { InvoiceForm, type RecipientOption } from "@/components/invoices/invoice-form";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { Button } from "@/components/ui/button";
import { NotFoundError } from "@/lib/errors";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import type { RecipientDetail } from "@/lib/recipients/serialize";
import { getCompanyProfile } from "@/services/company.service";
import { getInvoice } from "@/services/invoice.service";
import { listWorkspaceParticulars } from "@/services/particular.service";
import { getRecipient, listRecipientOptions } from "@/services/recipient.service";

async function EditInvoiceContent({ id }: { id: string }) {
  const ctx = await getTenantContext();
  const invoice = await getInvoice(ctx, id);
  const canManage = hasRole(ctx.role, "ADMIN");
  if (invoice.status !== "DRAFT") {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">{invoice.invoiceNumber}</h1>
            <p className="text-sm text-muted-foreground">Manage invoice</p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline"><Link href="/invoices">Back to invoices</Link></Button>
            <Button asChild><Link href={`/invoices/${id}/print`}>Print invoice</Link></Button>
          </div>
        </div>
        <InvoiceActions
          invoiceId={invoice.id}
          recipientId={invoice.values.recipientId}
          status={invoice.status}
          paymentStatus={invoice.paymentStatus}
          balanceDue={invoice.totals.balanceDue}
          payments={invoice.payments}
          canManage={canManage}
        />
      </div>
    );
  }

  const [recipientDetails, profile, sharedParticulars] = await Promise.all([
    listRecipientOptions(ctx),
    getCompanyProfile(ctx),
    listWorkspaceParticulars(ctx),
  ]);
  const selected = recipientDetails.some((detail) => detail.id === invoice.values.recipientId)
    ? undefined
    : await getRecipient(ctx, invoice.values.recipientId).catch((error: unknown) => {
      if (!(error instanceof NotFoundError)) throw error;
    });
  const toOption = (detail: RecipientDetail): RecipientOption => ({
    id: detail.id,
    name: detail.name,
    gstin: detail.gstin,
    stateCode: detail.address.stateCode,
    email: detail.email,
    phone: detail.phone,
    address: detail.address,
    city: detail.address.city,
    state: detail.address.state,
  });

  return (
    <div className="space-y-6">
      <InvoiceForm
        pageTitle={invoice.invoiceNumber || "Edit Invoice"}
        recipients={recipientDetails.map(toOption)}
        initialRecipient={selected ? toOption(selected) : undefined}
        issuerStateCode={profile.address.stateCode}
        issuerProfile={profile}
        defaultTerms={profile.defaultTerms ?? ""}
        defaultNotes={profile.defaultNotes ?? ""}
        initialInvoice={invoice}
        sharedParticulars={sharedParticulars}
        canEdit={hasRole(ctx.role, "STAFF")}
        canDelete={canManage}
        canFinalize={canManage}
      />
    </div>
  );
}

export default async function EditInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={<FormPageSkeleton />}>
      <EditInvoiceContent id={id} />
    </Suspense>
  );
}
