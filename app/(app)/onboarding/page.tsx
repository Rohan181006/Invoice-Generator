import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/company/onboarding-wizard";
import { toCompanyProfileValues } from "@/lib/company/profile";
import { UnauthorizedError } from "@/lib/errors";
import { getAuthSessionUser, type AuthSessionUser } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getCompanyProfile, isOnboardingCompleted } from "@/services/company.service";

export default async function OnboardingPage() {
  let authUser: AuthSessionUser;
  try {
    authUser = await getAuthSessionUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/sign-in");
    }
    throw error;
  }

  if (!authUser.tenantId) {
    const emptyProfile = toCompanyProfileValues({
      name: "",
      email: "",
      phone: "",
      logoFileId: "",
      signatureFileId: "",
      gstin: "",
      pan: "",
      jurisdiction: "",
      bankAccounts: [],
      invoicePrefix: "INV",
      financialYearStartMonth: 4,
      defaultTerms: "",
      defaultNotes: "",
    });
    return <OnboardingWizard initialProfile={emptyProfile} needsTenantCreation />;
  }

  const ctx = {
    tenantId: authUser.tenantId,
    userId: authUser.userId,
    role: authUser.role,
  };

  const onboardingCompleted = await isOnboardingCompleted(ctx);
  if (onboardingCompleted || !hasRole(ctx.role, "ADMIN")) {
    redirect("/dashboard");
  }
  const profile = await getCompanyProfile(ctx);

  return <OnboardingWizard initialProfile={profile} />;
}
