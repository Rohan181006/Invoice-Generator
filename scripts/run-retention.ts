import mongoose from "mongoose";
import { runDataRetentionJob } from "@/services/retention.service";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

async function main() {
  const report = await runDataRetentionJob();
  console.log("[retention-job] Completed:", JSON.stringify(report, null, 2));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error("[retention-job] Failed:", error);
  process.exit(1);
});
