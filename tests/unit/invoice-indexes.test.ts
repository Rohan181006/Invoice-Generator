import { describe, expect, it } from "vitest";
import { InvoiceModel } from "@/models/invoice.model";

describe("invoice query indexes", () => {
  it("supports recipient payment workspace filtering and oldest-first ordering", () => {
    const paymentWorkspaceIndex = InvoiceModel.schema
      .indexes()
      .find(([keys]) =>
        JSON.stringify(keys) ===
        JSON.stringify({
          tenantId: 1,
          recipientId: 1,
          status: 1,
          isDeleted: 1,
          invoiceDate: 1,
          invoiceNumber: 1,
          _id: 1,
        }),
      );

    expect(paymentWorkspaceIndex).toBeDefined();
  });
});
