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
    return (
      <div className="space-y-4">
        <div>
          <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Company setup</h1>
          <p className="text-sm text-muted-foreground">
            Create your company profile to finish setting up your workspace.
          </p>
        </div>
        <OnboardingWizard initialProfile={emptyProfile} needsTenantCreation />
      </div>
    );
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

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-[28px] font-bold leading-[34px] text-heading sm:text-[34px] sm:leading-[40px]">Company setup</h1>
        <p className="text-sm text-muted-foreground">
          These details appear on your invoices.
        </p>
      </div>
      <OnboardingWizard initialProfile={profile} />
    </div>
  );
}
