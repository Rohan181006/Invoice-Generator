import { redirect } from "next/navigation";
import { GoogleLinkForm } from "@/components/auth/google-link-form";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import { connectToDatabase } from "@/lib/db/mongoose";
import { UserModel } from "@/models/user.model";

export const dynamic = "force-dynamic";

export default async function LinkGooglePage() {
  const session = await getAuthSessionUser();
  await connectToDatabase();
  const user = await UserModel.findById(session.userId).select("googleId").lean();
  if (user?.googleId || googleOnlyEnabled()) redirect(session.tenantId && session.onboardingComplete ? "/dashboard" : "/onboarding");
  return <GoogleLinkForm />;
}
