import { VerifyCodeForm } from "@/components/auth/verify-code-form";
import { redirect } from "next/navigation";
import { googleOnlyEnabled } from "@/lib/auth/google-policy";

export const dynamic = "force-dynamic";

export default function VerifyCodePage() {
  if (googleOnlyEnabled()) redirect("/sign-in");
  return (
    <main className="min-h-screen w-full">
      <VerifyCodeForm />
    </main>
  );
}
