import { SignupForm } from "@/components/auth/signup-form";
import { isPrivateDeployment } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignupPage() {
  return (
    <main className="min-h-screen w-full">
      <SignupForm requiresEmailVerification={isPrivateDeployment()} />
    </main>
  );
}
