import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

type Props = { params: Promise<{ version: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { version } = await params;
  return buildLegalMetadata("privacy", version);
}

export default async function PrivacyVersionPage({ params }: Props) {
  const { version } = await params;
  return renderLegalPage("privacy", { version });
}
