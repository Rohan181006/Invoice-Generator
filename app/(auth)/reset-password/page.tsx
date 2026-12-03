import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import {
  isValidResetToken,
  RESET_TOKEN_COOKIE_NAME,
} from "@/services/password-reset.service";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(RESET_TOKEN_COOKIE_NAME)?.value;
  const valid = await isValidResetToken(rawToken);
  if (!valid) {
    redirect("/forgot-password");
  }

  return (
    <main className="min-h-screen w-full">
      <ResetPasswordForm />
    </main>
  );
}
