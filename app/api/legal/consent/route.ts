import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/json";
import { assertSameOrigin, clientIp } from "@/lib/auth/request-security";
import { getUserSessionState } from "@/lib/auth/session-state";
import { AppError } from "@/lib/errors";
import { LEGAL_DOCUMENTS } from "@/legal.config";
import {
  evaluateLegalConsentStatus,
  getRequiredLegalVersions,
  recordLegalConsent,
} from "@/lib/legal/consent";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";

const acceptConsentSchema = z.object({
  documents: z.array(z.enum(["terms", "privacy", "dpa"])).min(1),
  signerName: z.string().trim().max(120).optional(),
});

export async function GET() {
  try {
    const authUser = await getAuthSessionUser();
    const user = await UserModel.findById(authUser.userId)
      .select("acceptedTermsVersion acceptedPrivacyVersion name")
      .lean();
    let acceptedDpaVersion = "";
    if (authUser.tenantId) {
      const tenant = await TenantModel.findById(authUser.tenantId)
        .select("acceptedDpaVersion")
        .lean();
      acceptedDpaVersion = tenant?.acceptedDpaVersion ?? "";
    }

    const required = getRequiredLegalVersions();
    const status = evaluateLegalConsentStatus({
      acceptedTermsVersion: user?.acceptedTermsVersion,
      acceptedPrivacyVersion: user?.acceptedPrivacyVersion,
      acceptedDpaVersion,
      hasTenant: Boolean(authUser.tenantId),
      required,
    });

    const missing = status.missingDocuments.map((slug) => ({
      slug,
      title: LEGAL_DOCUMENTS[slug].title,
      version: required[slug],
      changeSummary: LEGAL_DOCUMENTS[slug].changeSummary,
      href: `/${slug}`,
    }));

    return NextResponse.json({
      allCurrent: status.allCurrent,
      missing,
      userName: user?.name ?? "",
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Loading consent status failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await assertSameOrigin();
    const authUser = await getAuthSessionUser();
    const parsed = acceptConsentSchema.safeParse(await readJsonBody<unknown>(request));
    if (!parsed.success) {
      return NextResponse.json({ error: "Select at least one legal document to accept" }, { status: 400 });
    }

    await recordLegalConsent({
      userId: authUser.userId,
      tenantId: authUser.tenantId || undefined,
      documents: parsed.data.documents,
      method: "modal",
      ip: clientIp(request.headers),
      userAgent: request.headers.get("user-agent") ?? "",
      signerName: parsed.data.signerName,
    });

    const state = await getUserSessionState(authUser.userId, { bypassCache: true });

    return NextResponse.json({
      ok: true,
      legalConsentCurrent: state?.legalConsentCurrent ?? true,
      termsPrivacyCurrent: state?.termsPrivacyCurrent ?? true,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Recording legal consent failed", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
