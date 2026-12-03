import mongoose from "mongoose";
import { connectToDatabase, getDatabase } from "@/lib/db/mongoose";

if (process.env.MONGODB_URI === undefined) {
  try {
    process.loadEnvFile(".env");
  } catch {
    void 0;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has("--apply");
  const dropConsentCollection = args.has("--drop-consent-collection");

  if (!apply) {
    console.log("[migrate:dry-run] No database mutations will be executed.");
  } else {
    console.log(
      "[migrate:apply] Ensure you have taken a fresh backup first: mongodump --uri=\"$MONGODB_URI\" --archive=\"backup-pre-cleanup.archive\" --gzip",
    );
  }

  await connectToDatabase();
  const db = await getDatabase();

  const usersColl = db.collection("users");
  const tenantsColl = db.collection("tenants");
  const collections = await db.listCollections().toArray();
  const hasConsentRecords = collections.some((c) => c.name === "consentrecords");

  const [usersWithConsentFields, tenantsWithDpaField, consentDocsCount] = await Promise.all([
    usersColl.countDocuments({
      $or: [
        { acceptedTermsVersion: { $exists: true } },
        { acceptedPrivacyVersion: { $exists: true } },
      ],
    }),
    tenantsColl.countDocuments({ acceptedDpaVersion: { $exists: true } }),
    hasConsentRecords ? db.collection("consentrecords").countDocuments({}) : Promise.resolve(0),
  ]);

  const report: Record<string, unknown> = {
    mode: apply ? "apply" : "dry-run",
    candidates: {
      usersWithConsentFields,
      tenantsWithDpaField,
      consentRecordsCollectionExists: hasConsentRecords,
      consentRecordsDocumentCount: consentDocsCount,
    },
  };

  if (apply) {
    const [userUpdate, tenantUpdate] = await Promise.all([
      usersColl.updateMany(
        {
          $or: [
            { acceptedTermsVersion: { $exists: true } },
            { acceptedPrivacyVersion: { $exists: true } },
          ],
        },
        { $unset: { acceptedTermsVersion: "", acceptedPrivacyVersion: "" } },
      ),
      tenantsColl.updateMany(
        { acceptedDpaVersion: { $exists: true } },
        { $unset: { acceptedDpaVersion: "" } },
      ),
    ]);

    let droppedConsentCollection = false;
    if (dropConsentCollection && hasConsentRecords) {
      await db.collection("consentrecords").drop();
      droppedConsentCollection = true;
    }

    report.applied = {
      usersModified: userUpdate.modifiedCount,
      tenantsModified: tenantUpdate.modifiedCount,
      droppedConsentCollection,
    };
  }

  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error("[migrate:error]", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect().catch(() => undefined);
  });
