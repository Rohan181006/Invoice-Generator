import type { ShipmentRowFormValue } from "@/schemas/invoice";

export function emptyShipmentRow(): ShipmentRowFormValue {
  return {
    beSbNo: "", beSbDate: "", description: "", dutyRupees: null,
    assessableValueRupees: null, packages: null, weight: null,
    hawbNo: "", hawbDate: "", mawbNo: "", mawbDate: "",
  };
}

export function hasShipmentDetails(row: ShipmentRowFormValue): boolean {
  return Boolean(
    [row.beSbNo, row.beSbDate, row.description, row.hawbNo, row.hawbDate, row.mawbNo, row.mawbDate]
      .some((value) => value?.trim()) ||
    row.dutyRupees || row.assessableValueRupees || row.packages || row.weight,
  );
}

export function getShipmentRequirementErrors(rows: ShipmentRowFormValue[]): string[] {
  if (!rows.length) return ["Add at least one shipment row."];
  return rows.flatMap((row, index) => {
    const missing: string[] = [];
    if (!row.beSbNo?.trim()) missing.push("BE Number");
    if (!row.beSbDate?.trim()) missing.push("BE Date");
    if (!row.description?.trim()) missing.push("Shipment Description");
    if (row.dutyRupees === null || !Number.isFinite(row.dutyRupees) || row.dutyRupees < 0) missing.push("Duty");
    if (!((row.assessableValueRupees ?? 0) > 0)) missing.push("Assessable Value");
    if (!((row.packages ?? 0) > 0)) missing.push("Packages");
    if (!((row.weight ?? 0) > 0)) missing.push("Weight");
    const hawb = Boolean(row.hawbNo?.trim());
    const mawb = Boolean(row.mawbNo?.trim());
    if (!hawb && !mawb) missing.push("HAWB or MAWB Number and Date");
    if ((hawb || row.hawbDate?.trim()) && (!hawb || !row.hawbDate?.trim())) missing.push("complete HAWB Number and Date");
    if ((mawb || row.mawbDate?.trim()) && (!mawb || !row.mawbDate?.trim())) missing.push("complete MAWB Number and Date");
    return missing.length ? [`Shipment ${index + 1} requires ${missing.join(", ")}.`] : [];
  });
}
