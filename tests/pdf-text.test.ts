import { describe, expect, it } from "vitest";
import { expectPdfTextNotToContain, expectPdfTextToContain, normalizePdfText } from "../e2e/helpers/pdf-text";

describe("PDF text extraction matching", () => {
  it("matches glyph spacing inside words without removing word boundaries", () => {
    expect(() => expectPdfTextToContain("PAR T ICUL AR S", "PARTICULARS")).not.toThrow();
    expect(() => expectPdfTextToContain("Globa l Im por te r s", "Global Importers")).not.toThrow();
    expect(() => expectPdfTextToContain("GlobalImporters", "Global Importers")).toThrow();
  });

  it("matches glyph spacing in negative assertions", () => {
    expect(() => expectPdfTextNotToContain("Power ed by Netlify", "Powered by")).toThrow();
  });

  it("collapses layout whitespace but preserves one word separator", () => {
    expect(normalizePdfText("  Global \n  Importers  ")).toBe("Global Importers");
  });

  it("rejects empty expected text", () => {
    expect(() => expectPdfTextToContain("any extracted text", "  ")).toThrow();
  });
});
