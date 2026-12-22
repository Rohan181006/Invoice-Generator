import Link from "next/link";
import { Suspense } from "react";
import { InvoiceForm, type RecipientOption } from "@/components/invoices/invoice-form";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getCompanyProfile } from "@/services/company.service";
import { listWorkspaceParticulars } from "@/services/particular.service";
import { listRecipientOptions } from "@/services/recipient.service";

async function NewInvoiceContent() {
  const ctx = await getTenantContext();
  const [recipientDetails, profile, sharedParticulars] = await Promise.all([
    listRecipientOptions(ctx),
    getCompanyProfile(ctx),
    listWorkspaceParticulars(ctx),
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

  if (recipients.length === 0) {
    return (
      <div className="space-y-6 p-2">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">New Invoice</h1>
          <p className="text-sm text-muted-foreground">
            Add a recipient before creating your first invoice.
          </p>
        </div>
        <div className="rounded-[12px] border border-border bg-card p-10 text-center shadow-soft">
          <p className="text-muted-foreground">Add a recipient before creating an invoice.</p>
          <Button asChild className="mt-4">
            <Link href="/recipients/new">Add recipient</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <InvoiceForm
      pageTitle="New Invoice"
      recipients={recipients}
      issuerStateCode={profile.address.stateCode}
      issuerProfile={profile}
      defaultTerms={profile.defaultTerms ?? ""}
      defaultNotes={profile.defaultNotes ?? ""}
      sharedParticulars={sharedParticulars}
      canEdit={hasRole(ctx.role, "STAFF")}
      canDelete={hasRole(ctx.role, "ADMIN")}
      canFinalize={hasRole(ctx.role, "ADMIN")}
    />
  );
}

export default function NewInvoicePage() {
  return (
    <Suspense fallback={<FormPageSkeleton />}>
      <NewInvoiceContent />
    </Suspense>
  );
}
