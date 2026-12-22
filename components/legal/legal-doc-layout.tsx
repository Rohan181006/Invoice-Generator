import Link from "next/link";
import { AnchorCopyButton, LegalPrintButtons } from "@/components/legal/legal-actions";
import { LegalShell } from "@/components/legal/legal-shell";
import { LEGAL_PLACEHOLDERS } from "@/legal.config";
import type { LoadedLegalDocument } from "@/lib/legal/documents";
import type { MarkdownInlineToken } from "@/lib/legal/markdown";

function renderInlineTokens(tokens: MarkdownInlineToken[]) {
  return tokens.map((token, idx) => {
    if (token.type === "text") {
      return <span key={idx}>{token.value}</span>;
    }
    if (token.type === "strong") {
      return (
        <strong key={idx} className="font-semibold text-heading">
          {token.value}
        </strong>
      );
    }
    if (token.type === "em") {
      return <em key={idx}>{token.value}</em>;
    }
    if (token.type === "code") {
      return (
        <code
          key={idx}
          className="rounded bg-panel px-1.5 py-0.5 font-mono text-[0.88em] text-heading"
        >
          {token.value}
        </code>
      );
    }
    if (token.type === "link") {
      const isInternal = token.href.startsWith("/");
      if (isInternal) {
        return (
          <Link
            key={idx}
            href={token.href}
            className="font-medium text-primary underline underline-offset-4 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {token.label}
          </Link>
        );
      }
      return (
        <a
          key={idx}
          href={token.href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline underline-offset-4 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {token.label}
        </a>
      );
    }
    return null;
  });
}

export function LegalDocLayout({
  document,
  autoPrint = false,
}: {
  document: LoadedLegalDocument;
  autoPrint?: boolean;
}) {
  const { meta, version, isCurrentVersion, availableVersions, parsed } = document;
  const h2Headings = parsed.headings.filter((h) => h.level === 2);

  return (
    <LegalShell>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 lg:flex-row lg:items-start">
        {/* Sticky Table of Contents (Desktop left column) */}
        <aside className="no-print w-full shrink-0 lg:sticky lg:top-8 lg:w-[240px]">
          <div className="rounded-[12px] border border-border bg-card p-4 shadow-soft">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              On this page
            </p>
            <nav aria-label="Table of contents" className="mt-3 space-y-1.5">
              {h2Headings.map((heading) => (
                <a
                  key={heading.id}
                  href={`#${heading.id}`}
                  className="block rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-panel hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {heading.text}
                </a>
              ))}
            </nav>

            {availableVersions.length > 0 && (
              <div className="mt-5 border-t border-border pt-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Versions
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {availableVersions.map((ver) => (
                    <Link
                      key={ver}
                      href={ver === meta.currentVersion ? `/${meta.slug}` : `/${meta.slug}/v${ver}`}
                      className={
                        ver === version
                          ? "rounded-[6px] bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-soft-foreground"
                          : "rounded-[6px] border border-border px-2.5 py-0.5 text-xs text-muted-foreground hover:text-heading"
                      }
                    >
                      v{ver}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Main reading container (~760px) */}
        <article className="legal-print-article w-full max-w-[760px] rounded-[12px] border border-border bg-card p-6 shadow-soft sm:p-10">
          {!isCurrentVersion && (
            <div className="mb-6 rounded-[12px] border border-border bg-panel px-4 py-3 text-sm text-foreground">
              You are viewing an archived version (v{version}).{" "}
              <Link href={`/${meta.slug}`} className="font-semibold text-primary underline">
                View current version (v{meta.currentVersion})
              </Link>
              .
            </div>
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary-soft-foreground">
                  Version {version}
                </span>
                <span>Last updated: {meta.lastUpdated}</span>
              </div>
              <h1 className="text-[30px] font-bold leading-tight tracking-tight text-heading sm:text-[34px]">
                {parsed.title || meta.title}
              </h1>
            </div>

            <LegalPrintButtons autoPrint={autoPrint} />
          </div>

          <div className="mt-7 space-y-5 text-[16.5px] leading-[1.7] text-foreground">
            {parsed.blocks.map((block, index) => {
              if (block.type === "heading") {
                if (block.level === 1) {
                  return null;
                }
                if (block.level === 2) {
                  return (
                    <h2
                      key={index}
                      id={block.id}
                      className="scroll-mt-24 pt-4 text-[22px] font-semibold tracking-tight text-heading flex items-center gap-2"
                    >
                      <span>{block.text}</span>
                      <AnchorCopyButton headingId={block.id} label={block.text} />
                    </h2>
                  );
                }
                return (
                  <h3
                    key={index}
                    id={block.id}
                    className="scroll-mt-24 pt-2 text-[18px] font-semibold text-heading flex items-center gap-1.5"
                  >
                    <span>{block.text}</span>
                    <AnchorCopyButton headingId={block.id} label={block.text} />
                  </h3>
                );
              }

              if (block.type === "hr") {
                return <hr key={index} className="my-6 border-border" />;
              }

              if (block.type === "paragraph") {
                return <p key={index}>{renderInlineTokens(block.tokens)}</p>;
              }

              if (block.type === "blockquote") {
                return (
                  <blockquote
                    key={index}
                    className="border-l-2 border-primary bg-panel/60 px-4 py-3 text-[15.5px] text-foreground"
                  >
                    {renderInlineTokens(block.tokens)}
                  </blockquote>
                );
              }

              if (block.type === "list") {
                const Tag = block.ordered ? "ol" : "ul";
                return (
                  <Tag
                    key={index}
                    className={
                      block.ordered
                        ? "list-decimal space-y-2 pl-6"
                        : "list-disc space-y-2 pl-6"
                    }
                  >
                    {block.items.map((item, itemIdx) => (
                      <li key={itemIdx}>{renderInlineTokens(item)}</li>
                    ))}
                  </Tag>
                );
              }

              if (block.type === "table") {
                return (
                  <div
                    key={index}
                    tabIndex={0}
                    role="region"
                    aria-label="Document table"
                    className="overflow-x-auto rounded-[12px] border border-border bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <table className="w-full text-left text-sm">
                      <thead className="bg-panel text-heading">
                        <tr>
                          {block.headers.map((cell, cIdx) => (
                            <th key={cIdx} className="px-4 py-3 font-semibold">
                              {renderInlineTokens(cell)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {block.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-[var(--table-hover)]">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-4 py-3 align-top">
                                {renderInlineTokens(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              }

              return null;
            })}
          </div>

          <section
            aria-label="Contact us"
            className="mt-10 rounded-[12px] border border-border bg-panel p-5"
          >
            <h2 className="text-base font-semibold text-heading">Contact us</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Questions about this document, privacy rights, or your workspace data can be sent to{" "}
              <span className="font-medium text-heading">{LEGAL_PLACEHOLDERS.SUPPORT_EMAIL}</span> or
              our Grievance Officer at{" "}
              <span className="font-medium text-heading">
                {LEGAL_PLACEHOLDERS.GRIEVANCE_OFFICER_NAME_AND_EMAIL}
              </span>
              . Signed-in users can also submit requests in{" "}
              <Link href="/settings/privacy" className="font-semibold text-primary underline">
                Privacy &amp; Data Settings
              </Link>
              .
            </p>
          </section>
        </article>
      </div>
    </LegalShell>
  );
}
