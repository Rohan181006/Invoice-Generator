import { paiseToRupees, rupeesToPaise } from "@/lib/gst/money";

export type PaymentAllocationInvoice = {
  id: string;
  invoiceNumber: string;
  invoiceDate: Date;
  grandTotalRupees: number;
  amountPaidRupees: number;
};

export type PaymentAllocation = {
  invoiceId: string;
  amountRupees: number;
  balanceAfterRupees: number;
};

export function allocateOldestFirst(
  invoices: PaymentAllocationInvoice[],
  amountReceivedRupees: number,
): {
  allocations: PaymentAllocation[];
  unallocatedCreditRupees: number;
} {
  if (!Number.isFinite(amountReceivedRupees) || amountReceivedRupees <= 0) {
    throw new RangeError("Payment amount must be greater than zero");
  }

  let remainingPaise = rupeesToPaise(amountReceivedRupees);
  if (remainingPaise <= 0) {
    throw new RangeError("Payment amount must be greater than zero");
  }

  const sortedInvoices = [...invoices].sort(
    (left, right) =>
      left.invoiceDate.getTime() - right.invoiceDate.getTime() ||
      left.invoiceNumber.localeCompare(right.invoiceNumber) ||
      left.id.localeCompare(right.id),
  );
  const allocations: PaymentAllocation[] = [];

  for (const invoice of sortedInvoices) {
    const balancePaise = Math.max(
      0,
      rupeesToPaise(invoice.grandTotalRupees) - rupeesToPaise(invoice.amountPaidRupees),
    );
    if (balancePaise === 0 || remainingPaise === 0) continue;

    const allocationPaise = Math.min(balancePaise, remainingPaise);
    remainingPaise -= allocationPaise;
    allocations.push({
      invoiceId: invoice.id,
      amountRupees: paiseToRupees(allocationPaise),
      balanceAfterRupees: paiseToRupees(balancePaise - allocationPaise),
    });
  }

  return {
    allocations,
    unallocatedCreditRupees: paiseToRupees(remainingPaise),
  };
}
