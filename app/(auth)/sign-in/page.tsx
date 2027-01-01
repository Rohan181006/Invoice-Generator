import { SignInForm } from "@/components/auth/sign-in-form";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  return (
    <main className="min-h-screen w-full">
      <SignInForm legacyLogin={!googleOnlyEnabled()} />
    </main>
  );
}
