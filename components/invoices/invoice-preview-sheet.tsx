"use client";

import { InvoiceDocument } from "@/components/invoices/invoice-document";
import type { InvoicePrintModel } from "@/services/invoice-print.service";

export type PreviewLineQtyRate = {
  qty: number;
  rate: number;
};

export function InvoicePreviewSheet({
  model,
}: {
  model: InvoicePrintModel;
  addressText?: string;
  lineQtyRates?: PreviewLineQtyRate[];
}) {
  return <InvoiceDocument model={model} preview />;
}
