import { redirect } from "next/navigation";
import { UnauthorizedError } from "@/lib/errors";
import { getAuthSessionUser } from "@/lib/tenancy/context";
import "../print-route.css";

export const dynamic = "force-dynamic";

/**
 * Dedicated layout for the print / batch-print routes. It deliberately does not
 * render the app shell, so the invoice wrapper is a direct child of <body> and
 * the print allowlist in print-route.css can hide every other body-level node
 * (platform badges, cookie banner, toasts, dev overlays, …).
 */
export default async function InvoicePrintLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let authUser;
  try {
    authUser = await getAuthSessionUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      redirect("/sign-in");
    }
    throw error;
  }

  if (!authUser.tenantId) {
    redirect("/onboarding");
  }

  return <div className="invoice-print-root">{children}</div>;
}
