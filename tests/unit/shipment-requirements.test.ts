import { describe, expect, it } from "vitest";
import { emptyShipmentRow, getShipmentRequirementErrors } from "@/lib/invoices/shipment-row";
import { shipmentRowFormSchema } from "@/schemas/invoice";

const valid = {
  ...emptyShipmentRow(), beSbNo: "BE123", beSbDate: "2026-12-01",
  description: "Cargo", dutyRupees: 0, assessableValueRupees: 100,
  packages: 2, weight: 10, hawbNo: "H123", hawbDate: "2026-12-01",
};

describe("shipment requirements", () => {
  it("starts required shipment numbers blank and still requires positive values", () => {
    const row = emptyShipmentRow();
    expect([row.assessableValueRupees, row.packages, row.weight]).toEqual([null, null, null]);
    expect(shipmentRowFormSchema.safeParse(row).success).toBe(false);
    expect(getShipmentRequirementErrors([{ ...valid, assessableValueRupees: null, packages: null, weight: null }]).join())
      .toContain("Assessable Value, Packages, Weight");
    expect(shipmentRowFormSchema.safeParse({ ...valid, assessableValueRupees: null, packages: null, weight: null }).success).toBe(true);
  });

  it("requires shipment details and at least one airway bill", () => {
    expect(getShipmentRequirementErrors([]).length).toBeGreaterThan(0);
    expect(getShipmentRequirementErrors([emptyShipmentRow()]).length).toBeGreaterThan(0);
    expect(getShipmentRequirementErrors([{ ...valid, hawbNo: "", hawbDate: "" }]).length).toBeGreaterThan(0);
  });

  it("accepts either complete airway bill and zero duty", () => {
    expect(getShipmentRequirementErrors([valid])).toEqual([]);
    expect(shipmentRowFormSchema.safeParse(valid).success).toBe(true);
    expect(shipmentRowFormSchema.safeParse({ ...valid, dutyRupees: null }).success).toBe(false);
    expect(getShipmentRequirementErrors([{ ...valid, dutyRupees: null }]).join()).toContain("Duty");
    expect(getShipmentRequirementErrors([{
      ...valid, hawbNo: "", hawbDate: "", mawbNo: "M123", mawbDate: "2026-12-02",
    }])).toEqual([]);
  });

  it("requires dates for any supplied airway bill and required shipment values", () => {
    expect(getShipmentRequirementErrors([{ ...valid, mawbNo: "M123" }]).length).toBeGreaterThan(0);
    expect(getShipmentRequirementErrors([{ ...valid, beSbDate: "", weight: 0 }]).length).toBeGreaterThan(0);
  });
});
