import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

export const metadata: Metadata = buildLegalMetadata("dpa");

export default async function DpaPage({
  searchParams,
}: {
  searchParams: Promise<{ print?: string }>;
}) {
  const params = await searchParams;
  return renderLegalPage("dpa", { autoPrint: params.print === "1" });
}
