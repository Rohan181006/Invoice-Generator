import { describe, expect, it } from "vitest";
import { expectPdfTextToContain, normalizePdfText } from "../e2e/helpers/pdf-text";

describe("PDF text extraction normalization", () => {
  it("removes extraction-only whitespace between glyphs", () => {
    expect(normalizePdfText("Globa l Im por te r s")).toBe("GlobalImporters");
  });

  it("keeps content assertions strict after whitespace normalization", () => {
    expect(() => expectPdfTextToContain("PAR T ICUL AR S", "PARTICULARS")).not.toThrow();
    expect(() => expectPdfTextToContain("Global Importers", "Global Exporters")).toThrow();
  });
});
