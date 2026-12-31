import { Types } from "mongoose";
import { workerSecretMatches } from "@/lib/drive/worker-auth";
import {
  processDrivePdfUploadJob,
  type DrivePdfUploadJobInput,
} from "@/lib/drive/pdf-worker";

export async function handleDrivePdfUploadBackground(request: Request): Promise<Response> {
  if (!workerSecretMatches(
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null,
    process.env.DRIVE_PDF_WORKER_SECRET,
  )) {
    return new Response(null, { status: 401 });
  }
  let input: Partial<DrivePdfUploadJobInput>;
  try {
    input = await request.json() as Partial<DrivePdfUploadJobInput>;
  } catch {
    return new Response(null, { status: 400 });
  }
  if (
    !Types.ObjectId.isValid(input.jobId ?? "") ||
    !Types.ObjectId.isValid(input.tenantId ?? "") ||
    !Types.ObjectId.isValid(input.invoiceId ?? "") ||
    typeof input.versionKey !== "string" ||
    input.versionKey.length > 160
  ) {
    return new Response(null, { status: 400 });
  }
  await processDrivePdfUploadJob(input as DrivePdfUploadJobInput);
  return new Response(null, { status: 202 });
}

export default async function handler(request: Request): Promise<Response> {
  return handleDrivePdfUploadBackground(request);
}

export const config = {
  background: true,
  method: "POST",
};
