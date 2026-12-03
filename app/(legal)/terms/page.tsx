import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

export const metadata: Metadata = buildLegalMetadata("terms");

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const params = await searchParams;
  return renderLegalPage("terms", { autoPrint: params.print === "1" });
}
