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
    const css = fs.readFileSync(path.join(root, "app/globals.css"), "utf8");
    expect(css).toContain(".invoice-theme-lock,");
    expect(css).toContain(".dark .invoice-theme-lock");
    expect(css).toContain("color-scheme: light;");
    expect(css).toContain("--invoice-accent: #1d4ed8;");
    expect(css).toContain("--invoice-text: #111827;");
    expect(css).toContain("--invoice-surface: #ffffff;");
    expect(css).toContain("print-color-adjust: exact;");
  });
});
