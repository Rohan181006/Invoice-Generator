import { connectToDatabase } from "@/lib/db/mongoose";
import { InvoicePdfFileModel } from "@/models/invoice-pdf-file.model";
import { dispatchDrivePdfUploadJob } from "@/lib/drive/invoice-pdfs";

const MAX_RECONCILE_BATCH = 10;
const MAX_UPLOAD_ATTEMPTS = 5;

export async function reconcileDrivePdfUploadJobs(): Promise<{
  scanned: number;
  dispatched: number;
  failedDispatches: number;
}> {
  await connectToDatabase();
  const now = new Date();
  const jobs = await InvoicePdfFileModel.collection.find({
    state: { $in: ["PENDING", "FAILED"] },
    attemptCount: { $lt: MAX_UPLOAD_ATTEMPTS },
    $and: [
      { $or: [{ lockExpiresAt: { $exists: false } }, { lockExpiresAt: { $lte: now } }] },
      { $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }] },
    ],
  })
    .sort({ nextAttemptAt: 1, updatedAt: 1 })
    .limit(MAX_RECONCILE_BATCH)
    .project<{ _id: import("mongoose").Types.ObjectId; tenantId: import("mongoose").Types.ObjectId; invoiceId: import("mongoose").Types.ObjectId; versionKey: string }>({
      _id: 1,
      tenantId: 1,
      invoiceId: 1,
      versionKey: 1,
    })
    .toArray();

  let dispatched = 0;
  let failedDispatches = 0;
  for (const job of jobs) {
    const accepted = await dispatchDrivePdfUploadJob({
      jobId: job._id.toString(),
      tenantId: job.tenantId.toString(),
      invoiceId: job.invoiceId.toString(),
      versionKey: job.versionKey,
    });
    if (accepted) dispatched += 1;
    else failedDispatches += 1;
  }
  return { scanned: jobs.length, dispatched, failedDispatches };
}
