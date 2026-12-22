import type { IInvoice, IInvoiceTotals } from "@/models/invoice.model";
import { toInvoiceFormValues } from "@/lib/gst/invoice-mapper";
import type { InvoiceFormValues } from "@/schemas/invoice";

export type PaymentSummary = {
  id: string;
  amount: number;
  paidAt: string;
  mode: IInvoice["payments"][number]["mode"];
  reference: string;
  note: string;
};

export type InvoiceSummary = {
  id: string;
  invoiceNumber: string;
  status: IInvoice["status"];
  paymentStatus: IInvoice["paymentStatus"];
  recipientName: string;
  invoiceDate: string;
  grandTotal: number;
  balanceDue: number;
  cancellationReason: string;
  updatedAt: string;
};

export type InvoiceDetail = {
  id: string;
  revision: number;
  invoiceNumber: string;
  status: IInvoice["status"];
  paymentStatus: IInvoice["paymentStatus"];
  cancellationReason: string;
  values: InvoiceFormValues;
  totals: IInvoiceTotals;
  payments: PaymentSummary[];
  updatedAt: string;
};

export function toInvoiceSummary(invoice: IInvoice): InvoiceSummary {
  return {
    id: invoice._id.toString(),
    invoiceNumber: invoice.invoiceNumber ?? "",
    status: invoice.status,
    paymentStatus: invoice.paymentStatus,
    recipientName: invoice.recipientName,
    invoiceDate: new Date(invoice.invoiceDate).toISOString().slice(0, 10),
    grandTotal: invoice.totals.grandTotal,
    balanceDue: invoice.totals.balanceDue,
    cancellationReason: invoice.cancellationReason ?? "",
    updatedAt: new Date(invoice.updatedAt).toISOString(),
  };
}

export function toInvoiceDetail(invoice: IInvoice): InvoiceDetail {
  return {
    id: invoice._id.toString(),
    revision: invoice.revision ?? 0,
    invoiceNumber: invoice.invoiceNumber ?? "",
    status: invoice.status,
    paymentStatus: invoice.paymentStatus,
    cancellationReason: invoice.cancellationReason ?? "",
    values: toInvoiceFormValues(invoice),
    totals: invoice.totals,
    payments: invoice.payments.map((payment) => ({
      id: payment._id.toString(),
      amount: payment.amount,
      paidAt: new Date(payment.paidAt).toISOString(),
      mode: payment.mode,
      reference: payment.reference,
      note: payment.note,
    })),
    updatedAt: new Date(invoice.updatedAt).toISOString(),
  };
}
