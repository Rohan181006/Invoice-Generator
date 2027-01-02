import type { Page } from "@playwright/test";

export async function applyShipmentDate(page: Page, field: "beSbDate" | "hawbDate" | "mawbDate") {
  await page.locator(`[id="shipmentRows.0.${field}"]`).click();
  await page.getByRole("button", { name: "Apply", exact: true }).click();
}

export async function fillRequiredShipment(page: Page) {
  await page.getByLabel("BE Number", { exact: true }).fill("BE-123");
  await applyShipmentDate(page, "beSbDate");
  await page.getByLabel("Shipment Description").fill("Test cargo");
  await page.getByLabel("Duty", { exact: true }).fill("0");
  await page.getByLabel("Assessable Value").fill("1000");
  await page.getByLabel("Packages").fill("2");
  await page.getByLabel("Weight").fill("10");
  await page.getByLabel("HAWB No.", { exact: true }).fill("H-123");
  await applyShipmentDate(page, "hawbDate");
}
