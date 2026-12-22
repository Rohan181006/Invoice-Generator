import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");

describe(".invoice-theme-lock isolation", () => {
  it("keeps InvoiceDocument free of app theme token utility classes", () => {
    const source = fs.readFileSync(
      path.join(root, "components/invoices/invoice-document.tsx"),
      "utf8",
    );
    expect(source).toContain("invoice-theme-lock");
    expect(source).not.toMatch(
      /\b(bg-background|text-foreground|border-border|bg-card|bg-panel|bg-primary|text-primary|text-heading|text-muted-foreground|text-destructive|text-slate-|border-slate-|text-red-)\b/,
    );
  });

  it("locks all invoice and app fallback CSS variables inside .invoice-theme-lock for both light and dark", () => {
    const css = fs.readFileSync(path.join(root, "app/invoice-print.css"), "utf8");
    expect(css).toContain(".invoice-theme-lock,");
    expect(css).toContain(".dark .invoice-theme-lock");
    expect(css).toContain("color-scheme: light;");
    expect(css).toContain("--invoice-accent: #1d4ed8;");
    expect(css).toContain("--invoice-text: #0b1220;");
    expect(css).toContain("--invoice-surface: #ffffff;");
    expect(css).toContain("print-color-adjust: exact;");
    expect(css).toContain("font-synthesis: none;");
  });

  it("keeps the heavy Inter scale on the invoice only", () => {
    const css = fs.readFileSync(path.join(root, "app/invoice-print.css"), "utf8");
    expect(css).toContain("--invoice-weight-normal: 600;");
    expect(css).toContain("--invoice-weight-heading: 800;");
    expect(css).toContain("--invoice-weight-title: 900;");
    expect(css).toContain(".invoice-document .doc-table th {");
    expect(css).toContain("color: #0b1220;");
    expect(css).toContain("background: var(--invoice-table-header);");
  });
});
