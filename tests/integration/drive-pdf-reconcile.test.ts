import "./setup";

import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { startMemoryMongo, stopMemoryMongo, resetMemoryMongo } from "./setup";

const dispatch = vi.hoisted(() => ({
  dispatchDrivePdfUploadJob: vi.fn(),
}));

vi.mock("@/lib/drive/invoice-pdfs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/drive/invoice-pdfs")>();
  return { ...actual, dispatchDrivePdfUploadJob: dispatch.dispatchDrivePdfUploadJob };
});

import { reconcileDrivePdfUploadJobs } from "@/lib/drive/pdf-reconcile";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { TenantModel } from "@/models/tenant.model";

describe("Drive PDF scheduled reconciliation", () => {
  let tenantId: string;
  let invoiceId: string;

  beforeAll(async () => {
    await startMemoryMongo();
    await InvoicePdfFileModel.init();
  });

  afterAll(async () => {
    await stopMemoryMongo();
  });

  beforeEach(async () => {
    await resetMemoryMongo();
    dispatch.dispatchDrivePdfUploadJob.mockReset().mockResolvedValue(true);
    const tenant = await TenantModel.create({
      name: "Reconcile tenant",
      companyProfile: { name: "Reconcile tenant" },
    });
    tenantId = tenant._id.toString();
    invoiceId = new Types.ObjectId().toString();
  });

  it("dispatches no more than ten due jobs and does not render PDFs", async () => {
    await InvoicePdfFileModel.insertMany(
      Array.from({ length: 12 }, (_, index) => ({
        tenantId: new Types.ObjectId(tenantId),
        invoiceId: new Types.ObjectId(),
        versionKey: `pdf-v3-FINAL-${index}`,
        filename: `INV-${index}.pdf`,
        state: "PENDING",
        attemptCount: 0,
      })),
    );

    await expect(reconcileDrivePdfUploadJobs()).resolves.toEqual({
      scanned: 10,
      dispatched: 10,
      failedDispatches: 0,
    });
    expect(dispatch.dispatchDrivePdfUploadJob).toHaveBeenCalledTimes(10);
  });

  it("ignores paused jobs and jobs scheduled for later retry", async () => {
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(invoiceId),
      versionKey: "pdf-v3-FINAL-paused",
      filename: "paused.pdf",
      state: "PAUSED",
      attemptCount: 0,
    });
    await InvoicePdfFileModel.create({
      tenantId: new Types.ObjectId(tenantId),
      invoiceId: new Types.ObjectId(),
      versionKey: "pdf-v3-FINAL-future",
      filename: "future.pdf",
      state: "FAILED",
      attemptCount: 1,
      nextAttemptAt: new Date(Date.now() + 60_000),
    });

    await expect(reconcileDrivePdfUploadJobs()).resolves.toEqual({
      scanned: 0,
      dispatched: 0,
      failedDispatches: 0,
    });
    expect(dispatch.dispatchDrivePdfUploadJob).not.toHaveBeenCalled();
  });
});
