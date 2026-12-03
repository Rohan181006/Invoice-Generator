import { describe, expect, it } from "vitest";
import {
  buildPdfFooterTemplate,
  buildPdfHeaderTemplate,
  escapeHtml,
} from "@/lib/invoices/pdf-templates";

describe("PDF header and footer templates", () => {
  it("escapes user-controlled text", () => {
    expect(escapeHtml(`<script>alert("x")</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );
    const header = buildPdfHeaderTemplate({
      companyName: "<img src=x>",
      invoiceNumber: "INV/2026/1",
    });
    expect(header).not.toContain("<img src=x>");
    expect(header).toContain("&lt;img src=x&gt;");
  });

  it("injects Playwright page number fields into the footer", () => {
    const footer = buildPdfFooterTemplate({ gstin: "27AAPFU0939F1ZV" });
    expect(footer).toContain("27AAPFU0939F1ZV");
    expect(footer).toContain('class="pageNumber"');
    expect(footer).toContain('class="totalPages"');
  });
});
