import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createElement } from "react";
import { LegalDocLayout } from "@/components/legal/legal-doc-layout";
import type { LegalDocumentSlug } from "@/legal.config";
import { getLegalDocument } from "@/lib/legal/documents";

export function buildLegalMetadata(slug: LegalDocumentSlug, version?: string): Metadata {
  const doc = getLegalDocument(slug, version);
  if (!doc) {
    return { title: "Document Not Found | Invoice Studio" };
  }
  const versionLabel = doc.isCurrentVersion ? `v${doc.version}` : `v${doc.version} (Archive)`;
  return {
    title: `${doc.meta.title} (${versionLabel}) | Invoice Studio`,
    description: doc.meta.description,
    robots: { index: true, follow: true },
  };
}

export function renderLegalPage(
  slug: LegalDocumentSlug,
  options: { version?: string; autoPrint?: boolean } = {},
) {
  const doc = getLegalDocument(slug, options.version);
  if (!doc) {
    notFound();
  }
  return createElement(LegalDocLayout, { document: doc, autoPrint: options.autoPrint });
}
