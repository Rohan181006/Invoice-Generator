import { SignUpForm } from "@/components/auth/sign-up-form";
import { isPrivateDeployment } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignUpPage() {
  return (
    <main className="min-h-screen w-full">
      <SignUpForm requiresEmailVerification={isPrivateDeployment()} />
    </main>
  );
}
