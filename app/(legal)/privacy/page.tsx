import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

export const metadata: Metadata = buildLegalMetadata("privacy");

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const params = await searchParams;
  return renderLegalPage("privacy", { autoPrint: params.print === "1" });
}
