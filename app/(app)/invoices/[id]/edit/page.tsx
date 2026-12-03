import { Suspense } from "react";
import { InvoiceActions } from "@/components/invoices/invoice-actions";
import { InvoiceForm, type RecipientOption } from "@/components/invoices/invoice-form";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getCompanyProfile } from "@/services/company.service";
import { getInvoice } from "@/services/invoice.service";
import { listRecipientOptions } from "@/services/recipient.service";

async function EditInvoiceContent({ id }: { id: string }) {
  const ctx = await getTenantContext();
  const [invoice, recipientDetails, profile] = await Promise.all([
    getInvoice(ctx, id),
    listRecipientOptions(ctx),
    getCompanyProfile(ctx),
  ]);
  const recipients: RecipientOption[] = recipientDetails.map((detail) => ({
    id: detail.id,
    name: detail.name,
    gstin: detail.gstin,
    stateCode: detail.address.stateCode,
    email: detail.email,
    phone: detail.phone,
    address: detail.address,
    city: detail.address.city,
    state: detail.address.state,
  }));

  return (
    <div className="space-y-6">
      <InvoiceForm
        pageTitle={invoice.invoiceNumber || "Edit Invoice"}
        recipients={recipients}
        issuerStateCode={profile.address.stateCode}
        issuerProfile={profile}
        defaultTerms={profile.defaultTerms ?? ""}
        defaultNotes={profile.defaultNotes ?? ""}
        initialInvoice={invoice}
        canEdit={invoice.status === "DRAFT" && hasRole(ctx.role, "STAFF")}
        canDelete={hasRole(ctx.role, "ADMIN")}
      />
      <InvoiceActions
        invoiceId={invoice.id}
        status={invoice.status}
        paymentStatus={invoice.paymentStatus}
        balanceDue={invoice.totals.balanceDue}
        payments={invoice.payments}
        canManage={hasRole(ctx.role, "ADMIN")}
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
