import fs from "node:fs";
import path from "node:path";
import {
  LEGAL_DOCUMENTS,
  LEGAL_PLACEHOLDERS,
  type LegalDocumentMeta,
  type LegalDocumentSlug,
  type LegalPlaceholderKey,
} from "@/legal.config";
import { parseLegalMarkdown, type ParsedMarkdownDocument } from "@/lib/legal/markdown";

const LEGAL_CONTENT_DIR = path.join(process.cwd(), "content", "legal");
const PLACEHOLDER_PATTERN = /\[\[[A-Z0-9_]+\]\]/g;

export type LoadedLegalDocument = {
  meta: LegalDocumentMeta;
  version: string;
  isCurrentVersion: boolean;
  availableVersions: string[];
  rawMarkdown: string;
  renderedMarkdown: string;
  parsed: ParsedMarkdownDocument;
  remainingPlaceholders: string[];
};

export function substituteLegalPlaceholders(
  markdown: string,
  placeholders: Record<string, string> = LEGAL_PLACEHOLDERS,
): string {
  return markdown.replace(/\{\{([A-Z0-9_]+)\}\}/g, (full, key: string) => {
    if (key in placeholders) {
      return placeholders[key as LegalPlaceholderKey] ?? full;
    }
    return full;
  });
}

export function findRemainingPlaceholders(text: string): string[] {
  return Array.from(new Set(text.match(PLACEHOLDER_PATTERN) ?? []));
}

export function assertNoLegalPlaceholders(
  texts: Array<{ label: string; content: string }>,
): void {
  const findings: string[] = [];
  for (const item of texts) {
    const found = findRemainingPlaceholders(item.content);
    if (found.length > 0) {
      findings.push(`${item.label}: ${found.join(", ")}`);
    }
  }
  if (findings.length > 0) {
    throw new Error(
      `Unresolved legal placeholders detected:\n${findings.join("\n")}\nFill all values in legal.config.ts before building for production.`,
    );
  }
}

export function normalizeVersionSegment(versionParam: string): string {
  return versionParam.trim().replace(/^v/i, "");
}

export function listLegalVersions(slug: LegalDocumentSlug): string[] {
  if (!fs.existsSync(LEGAL_CONTENT_DIR)) {
    return [];
  }
  const prefix = `${slug}.v`;
  return fs
    .readdirSync(LEGAL_CONTENT_DIR)
    .filter((file) => file.startsWith(prefix) && file.endsWith(".md"))
    .map((file) => file.slice(prefix.length, -3))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
}

export function getLegalDocument(
  slug: LegalDocumentSlug,
  versionInput?: string,
): LoadedLegalDocument | null {
  const meta = LEGAL_DOCUMENTS[slug];
  if (!meta) {
    return null;
  }

  const version = versionInput ? normalizeVersionSegment(versionInput) : meta.currentVersion;
  if (!/^\d+\.\d+$/.test(version)) {
    return null;
  }

  const filePath = path.join(LEGAL_CONTENT_DIR, `${slug}.v${version}.md`);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const rawMarkdown = fs.readFileSync(filePath, "utf8");
  const renderedMarkdown = substituteLegalPlaceholders(rawMarkdown);
  const parsed = parseLegalMarkdown(renderedMarkdown);
  const remainingPlaceholders = findRemainingPlaceholders(renderedMarkdown);
  const availableVersions = listLegalVersions(slug);

  return {
    meta,
    version,
    isCurrentVersion: version === meta.currentVersion,
    availableVersions,
    rawMarkdown,
    renderedMarkdown,
    parsed,
    remainingPlaceholders,
  };
}

export function getAllCurrentLegalDocuments(): LoadedLegalDocument[] {
  const slugs = Object.keys(LEGAL_DOCUMENTS) as LegalDocumentSlug[];
  return slugs
    .map((slug) => getLegalDocument(slug))
    .filter((doc): doc is LoadedLegalDocument => doc !== null);
}
