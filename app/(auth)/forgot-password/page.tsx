import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { redirect } from "next/navigation";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  if (googleOnlyEnabled()) redirect("/sign-in");
  return (
    <main className="min-h-screen w-full">
      <ForgotPasswordForm />
    </main>
  );
}
