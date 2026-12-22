import type { InvoicePrintModel } from "@/services/invoice-print.service";

export const JURISDICTION_SENTENCE_PREFIX = "Any Disputes are subjected for ";

export function jurisdictionSentence(city?: string | null): string {
  const cleanCity = (city ?? "").trim();
  if (!cleanCity) {
    return "";
  }
  return `${JURISDICTION_SENTENCE_PREFIX}${cleanCity} jurisdiction`;
}

/**
 * Removes the fixed jurisdiction sentence from legacy terms so the document does
 * not render it twice when the sentence is shown separately.
 */
export function termsWithoutJurisdiction(terms: string, city?: string | null): string {
  const sentence = jurisdictionSentence(city);
  if (!sentence) {
    return terms;
  }
  const escaped = sentence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return terms
    .replace(new RegExp(escaped, "g"), "")
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line, index, lines) => line.trim() !== "" || (index > 0 && index < lines.length - 1))
    .join("\n")
    .trim();
}

export function isDraftMissingHighCourtCity(
  model: Pick<InvoicePrintModel, "status" | "issuer">,
): boolean {
  return model.status === "DRAFT" && !(model.issuer.highCourtCity ?? "").trim();
}

export const MISSING_HIGH_COURT_CITY_MESSAGE =
  "Add High Court city in Company settings before printing or downloading this draft.";
