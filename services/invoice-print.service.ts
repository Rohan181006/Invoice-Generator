import { createHash } from "node:crypto";
import type {
  GstType,
  IBankSnapshot,
  IInvoice,
  IInvoiceParticular,
  IInvoiceTotals,
  IIssuerSnapshot,
  IRecipientSnapshot,
  IShipmentRow,
  InvoiceStatus,
} from "@/models/invoice.model";
import type { IAddress } from "@/models/tenant.model";
import { connectToDatabase } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import {
  isDraftMissingHighCourtCity,
  MISSING_HIGH_COURT_CITY_MESSAGE,
} from "@/lib/company/jurisdiction";
import { mergeNotesIntoTerms } from "@/lib/gst/invoice-mapper";
import type { PaymentSummary } from "@/lib/invoices/serialize";
import { toRecipientDetail } from "@/lib/recipients/serialize";
import { scopedFind, toObjectId } from "@/lib/tenancy/scope";
import type { CompanyProfileValues } from "@/schemas/tenant";
import type { TenantContext } from "@/lib/tenancy/types";
import { InvoiceModel } from "@/models/invoice.model";
import { RecipientModel } from "@/models/recipient.model";
import { getCompanyProfile, getCurrentCompanyProfile } from "./company.service";
import { getInvoiceDocument } from "./invoice.service";
import { getRecipient } from "./recipient.service";

export type InvoicePrintModel = {
  id: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  paymentStatus: IInvoice["paymentStatus"];
  payments: PaymentSummary[];
  invoiceDate: string;
  gstType: GstType;
  placeOfSupplyStateCode: string;
  shipper: string;
  issuerBillNumber: string;
  issuer: IIssuerSnapshot;
  recipient: IRecipientSnapshot;
  bank?: IBankSnapshot;
  shipmentRows: IShipmentRow[];
  particulars: IInvoiceParticular[];
  totals: IInvoiceTotals;
  terms: string;
  signatureEnabled: boolean;
  accentColor: string;
};

function toAddress(address: CompanyProfileValues["address"]): IAddress {
  return {
    line1: address.line1,
    line2: address.line2 ?? "",
    city: address.city,
    state: address.state,
    stateCode: address.stateCode,
    pincode: address.pincode,
  };
}

function issuerFromProfile(profile: CompanyProfileValues): IIssuerSnapshot {
  return {
    name: profile.name,
    address: toAddress(profile.address),
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    gstin: profile.gstin ?? "",
    pan: profile.pan ?? "",
    jurisdiction: profile.jurisdiction ?? "",
    highCourtCity: profile.highCourtCity ?? "",
    logoFileId: profile.logoFileId ?? "",
    signatureFileId: profile.signatureFileId ?? "",
  };
}

function bankFromProfile(profile: CompanyProfileValues): IBankSnapshot | undefined {
  const bank = profile.bankAccounts.find((account) => account.isDefault) ?? profile.bankAccounts[0];
  if (!bank) {
    return undefined;
  }
  return {
    accountNumber: bank.accountNumber,
    bankName: bank.bankName,
    branch: bank.branch,
    ifsc: bank.ifsc,
  };
}

export type InvoiceSnapshots = {
  issuerSnapshot: IIssuerSnapshot;
  recipientSnapshot: IRecipientSnapshot;
  bankSnapshot?: IBankSnapshot;
};

export async function buildInvoiceSnapshots(
  ctx: TenantContext,
  invoice: IInvoice,
  profile: CompanyProfileValues,
  prefetchedRecipient?: IRecipientSnapshot,
): Promise<InvoiceSnapshots> {
  const issuerSnapshot =
    (invoice.issuerSnapshot as IIssuerSnapshot | undefined) ?? issuerFromProfile(profile);

  let recipientSnapshot =
    (invoice.recipientSnapshot as IRecipientSnapshot | undefined) ?? prefetchedRecipient;
  if (!recipientSnapshot) {
    const detail = await getRecipient(ctx, invoice.recipientId.toString());
    recipientSnapshot = {
      name: detail.name,
      address: detail.address,
      gstin: detail.gstin,
      email: detail.email,
      phone: detail.phone,
    };
  }
  if (!invoice.recipientSnapshot) {
    recipientSnapshot = {
      ...recipientSnapshot,
      name: invoice.recipientName,
      gstin: invoice.recipientGstin,
      addressText: invoice.recipientAddressOverride || undefined,
    };
  }

  return {
    issuerSnapshot,
    recipientSnapshot,
    bankSnapshot: invoice.snapshotVersion ? invoice.bankSnapshot : invoice.bankSnapshot ?? bankFromProfile(profile),
  };
}

async function buildSinglePrintModel(
  ctx: TenantContext,
  invoice: IInvoice,
  profile: CompanyProfileValues,
  prefetchedRecipient?: IRecipientSnapshot,
): Promise<InvoicePrintModel> {
  const snapshots = await buildInvoiceSnapshots(ctx, invoice, profile, prefetchedRecipient);
  const model = toPrintModel(invoice, profile, snapshots);
  if (isDraftMissingHighCourtCity(model)) {
    throw new ValidationError(MISSING_HIGH_COURT_CITY_MESSAGE);
  }
  return model;
}

function toPrintModel(invoice: IInvoice, profile: CompanyProfileValues, snapshots: InvoiceSnapshots): InvoicePrintModel {
  const { issuerSnapshot, recipientSnapshot, bankSnapshot } = snapshots;

  const baseTerms = invoice.terms || profile.defaultTerms || "";
  const legacyNotes = invoice.notes || (!invoice.terms ? profile.defaultNotes || "" : "");

  return {
    id: invoice._id.toString(),
    invoiceNumber: invoice.invoiceNumber ?? "DRAFT",
    status: invoice.status,
    paymentStatus: invoice.paymentStatus,
    payments: invoice.payments.map((payment) => ({
      id: payment._id.toString(),
      amount: payment.amount,
      paidAt: new Date(payment.paidAt).toISOString(),
      mode: payment.mode,
      reference: payment.reference,
      note: payment.note,
    })),
    invoiceDate: new Date(invoice.invoiceDate).toISOString().slice(0, 10),
    gstType: invoice.gstType,
    placeOfSupplyStateCode: invoice.placeOfSupplyStateCode,
    shipper: invoice.shipper,
    issuerBillNumber: invoice.issuerBillNumber,
    issuer: issuerSnapshot,
    recipient: recipientSnapshot,
    bank: bankSnapshot,
    shipmentRows: invoice.shipmentRows,
    particulars: invoice.particulars,
    totals: invoice.totals,
    terms: invoice.snapshotVersion ? invoice.termsSnapshot ?? "" : mergeNotesIntoTerms(baseTerms, legacyNotes),
    signatureEnabled: invoice.signatureEnabled,
    accentColor: invoice.accentColorSnapshot ?? profile.accentColor,
  };
}

export async function buildInvoiceReview(ctx: TenantContext, invoice: IInvoice) {
  const profile = await getCurrentCompanyProfile(ctx);
  const snapshots = await buildInvoiceSnapshots(ctx, invoice, profile);
  const model = toPrintModel(invoice, profile, snapshots);
  const reviewKey = createHash("sha256").update(JSON.stringify({
    model,
    prefix: profile.invoicePrefix,
    financialYearStartMonth: profile.financialYearStartMonth,
  })).digest("hex");
  return { revision: invoice.revision ?? 0, reviewKey, model, snapshots, profile };
}

export async function getInvoicePrintModel(
  ctx: TenantContext,
  id: string,
): Promise<InvoicePrintModel> {
  const [invoice, profile] = await Promise.all([
    getInvoiceDocument(ctx, id),
    getCompanyProfile(ctx),
  ]);
  return buildSinglePrintModel(ctx, invoice, profile);
}

export async function getBatchInvoicePrintModels(
  ctx: TenantContext,
  ids: string[],
): Promise<InvoicePrintModel[]> {
  await connectToDatabase();
  const uniqueIds = Array.from(new Set(ids.filter(Boolean))).slice(0, 100);
  if (uniqueIds.length === 0) {
    return [];
  }
  const objectIds = uniqueIds.map((id) => toObjectId(id, "invoiceId"));
  const [invoices, profile] = await Promise.all([
    scopedFind(InvoiceModel, ctx, { _id: { $in: objectIds }, isDeleted: false }).lean<IInvoice[]>(),
    getCompanyProfile(ctx),
  ]);

  const missingRecipientIds = Array.from(
    new Set(
      invoices
        .filter((inv) => !inv.recipientSnapshot && inv.recipientId)
        .map((inv) => inv.recipientId.toString()),
    ),
  );
  const recipientMap = new Map<string, IRecipientSnapshot>();
  if (missingRecipientIds.length > 0) {
    const recipients = await scopedFind(RecipientModel, ctx, {
      _id: { $in: missingRecipientIds.map((rid) => toObjectId(rid, "recipientId")) },
    })
      .select("_id name gstin email phone address")
      .lean();
    for (const r of recipients) {
      const detail = toRecipientDetail(r);
      recipientMap.set(detail.id, {
        name: detail.name,
        address: detail.address,
        gstin: detail.gstin,
        email: detail.email,
        phone: detail.phone,
      });
    }
  }

  const byId = new Map(invoices.map((inv) => [inv._id.toString(), inv]));
  const ordered = uniqueIds
    .map((id) => byId.get(id))
    .filter((inv): inv is IInvoice => Boolean(inv));

  return Promise.all(
    ordered.map((inv) =>
      buildSinglePrintModel(
        ctx,
        inv,
        profile,
        recipientMap.get(inv.recipientId?.toString() ?? ""),
      ),
    ),
  );
}
