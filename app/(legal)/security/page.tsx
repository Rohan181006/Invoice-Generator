import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

export const metadata: Metadata = buildLegalMetadata("security");

export default async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const params = await searchParams;
  return renderLegalPage("security", { autoPrint: params.print === "1" });
}
