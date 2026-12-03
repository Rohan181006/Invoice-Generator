import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

export const metadata: Metadata = buildLegalMetadata("cookies");

export default async function CookiesPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const params = await searchParams;
  return renderLegalPage("cookies", { autoPrint: params.print === "1" });
}
