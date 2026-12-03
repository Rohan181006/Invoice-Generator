import Link from "next/link";
import { Suspense } from "react";
import { InvoiceForm, type RecipientOption } from "@/components/invoices/invoice-form";
import { FormPageSkeleton } from "@/components/shell/page-skeletons";
import { Button } from "@/components/ui/button";
import { getTenantContext } from "@/lib/tenancy/context";
import { getCompanyProfile } from "@/services/company.service";
import { peekNextInvoiceNumber } from "@/services/invoice-number.service";
import { listRecipientOptions } from "@/services/recipient.service";

async function NewInvoiceContent() {
  const ctx = await getTenantContext();
  const [recipientDetails, profile] = await Promise.all([
    listRecipientOptions(ctx),
    getCompanyProfile(ctx),
  ]);
  const suggestedInvoiceNumber = await peekNextInvoiceNumber(ctx, new Date(), {
    prefix: profile.invoicePrefix,
    financialYearStartMonth: profile.financialYearStartMonth,
  });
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
          <h1 className="text-2xl font-semibold tracking-tight">New Invoice</h1>
          <p className="text-sm text-muted-foreground">
            Add a recipient before creating your first invoice.
          </p>
        </div>
        <div className="rounded-[18px] border border-border bg-card p-10 text-center shadow-soft">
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
      suggestedInvoiceNumber={suggestedInvoiceNumber}
      defaultTerms={profile.defaultTerms ?? ""}
      defaultNotes={profile.defaultNotes ?? ""}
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
