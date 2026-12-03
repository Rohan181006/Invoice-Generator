export type MarkdownInlineToken =
  | { type: "text"; value: string }
  | { type: "strong"; value: string }
  | { type: "em"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; label: string; href: string };

export type MarkdownHeading = {
  id: string;
  level: 1 | 2 | 3;
  text: string;
};

export type MarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; id: string; text: string }
  | { type: "paragraph"; tokens: MarkdownInlineToken[] }
  | { type: "list"; ordered: boolean; items: MarkdownInlineToken[][] }
  | { type: "blockquote"; tokens: MarkdownInlineToken[] }
  | { type: "table"; headers: MarkdownInlineToken[][]; rows: MarkdownInlineToken[][][] }
  | { type: "hr" };

export type ParsedMarkdownDocument = {
  title: string;
  headings: MarkdownHeading[];
  blocks: MarkdownBlock[];
};

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function tokenizeInline(input: string): MarkdownInlineToken[] {
  const tokens: MarkdownInlineToken[] = [];
  const pattern = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*)/g;
  let lastIndex = 0;

  for (const match of input.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      tokens.push({ type: "text", value: input.slice(lastIndex, start) });
    }
    if (match[2] !== undefined && match[3] !== undefined) {
      tokens.push({ type: "link", label: match[2], href: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ type: "strong", value: match[4] });
    } else if (match[5] !== undefined) {
      tokens.push({ type: "code", value: match[5] });
    } else if (match[6] !== undefined) {
      tokens.push({ type: "em", value: match[6] });
    }
    lastIndex = start + match[0].length;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: "text", value: input.slice(lastIndex) });
  }
  return tokens;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
}

export function parseLegalMarkdown(source: string): ParsedMarkdownDocument {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  const headings: MarkdownHeading[] = [];
  const slugCounts = new Map<string, number>();
  let title = "";
  let i = 0;

  function uniqueSlug(rawText: string): string {
    const base = slugifyHeading(rawText) || "section";
    const seen = slugCounts.get(base) ?? 0;
    slugCounts.set(base, seen + 1);
    return seen === 0 ? base : `${base}-${seen + 1}`;
  }

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed === "---" || trimmed === "***") {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3;
      const text = headingMatch[2]!.trim();
      const id = uniqueSlug(text);
      if (level === 1 && !title) {
        title = text;
      } else {
        headings.push({ id, level, text });
      }
      blocks.push({ type: "heading", level, id, text });
      i += 1;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("> ")) {
        quoteLines.push((lines[i] ?? "").trim().slice(2));
        i += 1;
      }
      blocks.push({ type: "blockquote", tokens: tokenizeInline(quoteLines.join(" ")) });
      continue;
    }

    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1] ?? "")
    ) {
      const headerCells = splitTableRow(trimmed).map((cell) => tokenizeInline(cell));
      i += 2;
      const rows: MarkdownInlineToken[][][] = [];
      while (i < lines.length && (lines[i] ?? "").trim().includes("|")) {
        const rowLine = (lines[i] ?? "").trim();
        if (!rowLine) break;
        rows.push(splitTableRow(rowLine).map((cell) => tokenizeInline(cell)));
        i += 1;
      }
      blocks.push({ type: "table", headers: headerCells, rows });
      continue;
    }

    if (/^-\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const itemRegex = ordered ? /^\d+\.\s+(.+)$/ : /^-\s+(.+)$/;
      const items: MarkdownInlineToken[][] = [];
      while (i < lines.length) {
        const current = (lines[i] ?? "").trim();
        const match = itemRegex.exec(current);
        if (!match) break;
        items.push(tokenizeInline(match[1]!.trim()));
        i += 1;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (i < lines.length) {
      const current = (lines[i] ?? "").trim();
      if (
        !current ||
        current === "---" ||
        /^(#{1,3})\s+/.test(current) ||
        current.startsWith("> ") ||
        /^-\s+/.test(current) ||
        /^\d+\.\s+/.test(current) ||
        (current.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? ""))
      ) {
        break;
      }
      paragraphLines.push(current);
      i += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: "paragraph", tokens: tokenizeInline(paragraphLines.join(" ")) });
    }
  }

  return { title, headings, blocks };
}
