import { reconcileDrivePdfUploadJobs } from "@/lib/drive/pdf-reconcile";

export async function handleDrivePdfUploadReconcile(): Promise<void> {
  const summary = await reconcileDrivePdfUploadJobs();
  console.info("Drive PDF reconciliation complete", summary);
}

export default async function handler(): Promise<void> {
  await handleDrivePdfUploadReconcile();
}
