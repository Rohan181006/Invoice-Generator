import { redirect } from "next/navigation";
import { AppQueryProvider } from "@/components/app-query-provider";
import { AppShell } from "@/components/shell/app-shell";
import { auth } from "@/lib/auth/auth";
import { isPrivateDeployment } from "@/lib/env";
import { UnauthorizedError } from "@/lib/errors";
import { getAuthSessionUser, type AuthSessionUser } from "@/lib/tenancy/context";
import { hasRole } from "@/lib/tenancy/types";
import { getTenantShellInfo } from "@/services/company.service";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let authUser: AuthSessionUser;
  try {
    authUser = await getAuthSessionUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/sign-in");
    }
    throw error;
  }

  const session = await auth();
  const info = authUser.tenantId
    ? await getTenantShellInfo({
        tenantId: authUser.tenantId,
        userId: authUser.userId,
        role: authUser.role,
      })
    : { companyName: "Invoice Studio", onboardingCompleted: false };

  return (
    <AppQueryProvider session={session}>
      <AppShell
        companyName={info.companyName}
        onboardingCompleted={info.onboardingCompleted}
        canManageCompany={hasRole(authUser.role, "ADMIN")}
        internalOnly={isPrivateDeployment()}
      >
        <div className="p-4 sm:p-6 print:p-0">{children}</div>
      </AppShell>
    </AppQueryProvider>
  );
}
