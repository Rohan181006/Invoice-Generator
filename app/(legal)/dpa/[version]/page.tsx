import type { Metadata } from "next";
import { buildLegalMetadata, renderLegalPage } from "@/lib/legal/page-helpers";

type Props = { params: Promise<{ version: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { version } = await params;
  return buildLegalMetadata("dpa", version);
}

export default async function DpaVersionPage({ params }: Props) {
  const { version } = await params;
  return renderLegalPage("dpa", { version });
}
