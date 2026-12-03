import {
  LEGAL_DOCUMENTS,
  type ConsentDocumentSlug,
} from "@/legal.config";
import { invalidateUserSessionCache } from "@/lib/auth/session-state";
import { connectToDatabase } from "@/lib/db/mongoose";
import { toObjectId } from "@/lib/tenancy/scope";
import {
  ConsentRecordModel,
  type ConsentMethod,
} from "@/models/consent-record.model";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";

export type RequiredLegalVersions = Record<ConsentDocumentSlug, string>;

let testVersionOverrides: Partial<RequiredLegalVersions> | null = null;

export function setLegalVersionOverridesForTest(
  overrides: Partial<RequiredLegalVersions> | null,
): void {
  testVersionOverrides = overrides;
}

export function getRequiredLegalVersions(): RequiredLegalVersions {
  return {
    terms:
      testVersionOverrides?.terms ??
      process.env.LEGAL_TERMS_VERSION?.trim() ??
      LEGAL_DOCUMENTS.terms.currentVersion,
    privacy:
      testVersionOverrides?.privacy ??
      process.env.LEGAL_PRIVACY_VERSION?.trim() ??
      LEGAL_DOCUMENTS.privacy.currentVersion,
    dpa:
      testVersionOverrides?.dpa ??
      process.env.LEGAL_DPA_VERSION?.trim() ??
      LEGAL_DOCUMENTS.dpa.currentVersion,
  };
}

export function evaluateLegalConsentStatus(input: {
  acceptedTermsVersion?: string;
  acceptedPrivacyVersion?: string;
  acceptedDpaVersion?: string;
  hasTenant: boolean;
  required?: RequiredLegalVersions;
}): {
  termsCurrent: boolean;
  privacyCurrent: boolean;
  dpaCurrent: boolean;
  allCurrent: boolean;
  missingDocuments: ConsentDocumentSlug[];
} {
  const required = input.required ?? getRequiredLegalVersions();
  const termsCurrent = input.acceptedTermsVersion === required.terms;
  const privacyCurrent = input.acceptedPrivacyVersion === required.privacy;
  const dpaCurrent = !input.hasTenant || input.acceptedDpaVersion === required.dpa;

  const missingDocuments: ConsentDocumentSlug[] = [];
  if (!termsCurrent) missingDocuments.push("terms");
  if (!privacyCurrent) missingDocuments.push("privacy");
  if (input.hasTenant && !dpaCurrent) missingDocuments.push("dpa");

  return {
    termsCurrent,
    privacyCurrent,
    dpaCurrent,
    allCurrent: missingDocuments.length === 0,
    missingDocuments,
  };
}

export async function recordLegalConsent(input: {
  userId: string;
  tenantId?: string;
  documents: ConsentDocumentSlug[];
  method: ConsentMethod;
  ip: string;
  userAgent?: string;
  signerName?: string;
}): Promise<void> {
  if (input.documents.length === 0) {
    return;
  }
  await connectToDatabase();
  const required = getRequiredLegalVersions();
  const now = new Date();
  const userObjectId = toObjectId(input.userId, "userId");
  const tenantObjectId = input.tenantId ? toObjectId(input.tenantId, "tenantId") : undefined;

  const docsToInsert = input.documents.map((doc) => ({
    userId: userObjectId,
    ...(tenantObjectId ? { tenantId: tenantObjectId } : {}),
    document: doc,
    version: required[doc],
    acceptedAt: now,
    ip: input.ip || "unknown",
    userAgent: (input.userAgent ?? "").slice(0, 500),
    method: input.method,
    ...(doc === "dpa" && input.signerName ? { signerName: input.signerName.trim() } : {}),
  }));

  await ConsentRecordModel.insertMany(docsToInsert);

  const userUpdates: Record<string, string> = {};
  if (input.documents.includes("terms")) {
    userUpdates.acceptedTermsVersion = required.terms;
  }
  if (input.documents.includes("privacy")) {
    userUpdates.acceptedPrivacyVersion = required.privacy;
  }
  if (Object.keys(userUpdates).length > 0) {
    await UserModel.updateOne({ _id: userObjectId }, { $set: userUpdates });
  }

  if (tenantObjectId && input.documents.includes("dpa")) {
    await TenantModel.updateOne(
      { _id: tenantObjectId },
      { $set: { acceptedDpaVersion: required.dpa } },
    );
  }

  invalidateUserSessionCache(input.userId);
}

export async function getUserConsentHistory(userId: string) {
  await connectToDatabase();
  const records = await ConsentRecordModel.find({ userId: toObjectId(userId, "userId") })
    .sort({ acceptedAt: -1 })
    .select("document version acceptedAt method signerName")
    .lean();

  return records.map((row) => ({
    id: row._id.toString(),
    document: row.document,
    version: row.version,
    acceptedAt: row.acceptedAt.toISOString(),
    method: row.method,
    signerName: row.signerName ?? undefined,
  }));
}
