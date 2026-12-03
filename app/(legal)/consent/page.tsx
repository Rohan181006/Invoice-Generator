import { redirect } from "next/navigation";
import { AppQueryProvider } from "@/components/app-query-provider";
import { ConsentGateModal } from "@/components/legal/consent-gate-modal";
import { LEGAL_DOCUMENTS } from "@/legal.config";
import { auth } from "@/lib/auth/auth";
import { UnauthorizedError } from "@/lib/errors";
import { evaluateLegalConsentStatus, getRequiredLegalVersions } from "@/lib/legal/consent";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import { TenantModel } from "@/models/tenant.model";
import { UserModel } from "@/models/user.model";

export const dynamic = "force-dynamic";

export default async function ConsentPage() {
  let authUser;
  try {
    authUser = await getAuthSessionUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/sign-in");
    }
    throw error;
  }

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

  if (status.allCurrent) {
    redirect(authUser.tenantId ? "/dashboard" : "/onboarding");
  }

  const missingDocs = status.missingDocuments.map((slug) => ({
    slug,
    title: LEGAL_DOCUMENTS[slug].title,
    version: required[slug],
    changeSummary: LEGAL_DOCUMENTS[slug].changeSummary,
    href: `/${slug}`,
  }));

  const session = await auth();

  return (
    <AppQueryProvider session={session}>
      <main className="min-h-screen bg-background text-foreground">
        <ConsentGateModal
          missingDocs={missingDocs}
          defaultSignerName={user?.name ?? ""}
          hasTenant={Boolean(authUser.tenantId)}
        />
      </main>
    </AppQueryProvider>
  );
}
