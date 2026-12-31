import { beforeEach, describe, expect, it, vi } from "vitest";

const worker = vi.hoisted(() => ({
  processDrivePdfUploadJob: vi.fn(),
}));

vi.mock("@/lib/drive/pdf-worker", () => worker);

import { handleDrivePdfUploadBackground } from "@/netlify/functions/drive-pdf-upload-background";

describe("Drive PDF background function", () => {
  beforeEach(() => {
    worker.processDrivePdfUploadJob.mockReset().mockResolvedValue(undefined);
    vi.stubEnv("DRIVE_PDF_WORKER_SECRET", "shared-worker-secret");
  });

  it("rejects missing and incorrect worker credentials before reading a job", async () => {
    const missing = await handleDrivePdfUploadBackground(
      new Request("http://localhost/worker", { method: "POST", body: "{}" }),
    );
    const wrong = await handleDrivePdfUploadBackground(
      new Request("http://localhost/worker", {
        method: "POST",
        headers: { Authorization: "Bearer wrong-secret" },
        body: "{}",
      }),
    );

    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(worker.processDrivePdfUploadJob).not.toHaveBeenCalled();
  });

  it("validates scoped job identity before processing", async () => {
    const response = await handleDrivePdfUploadBackground(
      new Request("http://localhost/worker", {
        method: "POST",
        headers: { Authorization: "Bearer shared-worker-secret" },
        body: JSON.stringify({
          jobId: "not-an-id",
          tenantId: "tenant",
          invoiceId: "invoice",
          versionKey: "pdf-v3-FINAL-1",
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(worker.processDrivePdfUploadJob).not.toHaveBeenCalled();
  });

  it("passes a valid tenant-scoped job to the authenticated worker", async () => {
    const job = {
      jobId: "507f1f77bcf86cd799439011",
      tenantId: "507f191e810c19729de860ea",
      invoiceId: "507f1f77bcf86cd799439012",
      versionKey: "pdf-v3-FINAL-1",
    };
    const response = await handleDrivePdfUploadBackground(
      new Request("http://localhost/worker", {
        method: "POST",
        headers: { Authorization: "Bearer shared-worker-secret" },
        body: JSON.stringify(job),
      }),
    );

    expect(response.status).toBe(202);
    expect(worker.processDrivePdfUploadJob).toHaveBeenCalledWith(job);
  });
});
