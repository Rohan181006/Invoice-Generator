import { connectToDatabase } from "@/lib/db/mongoose";
import { UserModel } from "@/models/user.model";
import mongoose from "mongoose";

async function main() {
  mongoose.set("autoIndex", false);
  mongoose.set("autoCreate", false);
  await connectToDatabase();
  const users = await UserModel.find({ isActive: true })
    .select("_id email role tenantId googleId googleLinkedAt")
    .lean();
  const missing = users.filter((user) => !user.googleId);
  const historical = users.filter((user) => user.googleId && !user.googleLinkedAt);
  console.log(`Active accounts without Google binding: ${missing.length}`);
  console.log(`Historical Google bindings requiring review: ${historical.length}`);
  // IDs allow an operator to reconcile accounts without printing credentials or tokens.
  for (const user of [...missing, ...historical]) {
    console.log(JSON.stringify({
      userId: user._id.toString(), tenantId: user.tenantId?.toString() ?? "",
      role: user.role, status: user.googleId ? "review-existing-binding" : "link-required",
    }));
  }
}

main().catch(() => {
  console.error("Google migration audit failed. Check database access securely.");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
