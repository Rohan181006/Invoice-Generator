export function normalizePdfText(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

function expectedTextPattern(expected: string): RegExp {
  const words = normalizePdfText(expected).split(" ").filter(Boolean);
  if (words.length === 0) {
    throw new Error("Expected PDF text must not be empty");
  }

  const pattern = words
    .map((word) =>
      Array.from(word)
        .map((character) => character.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
        .join("\\s*"),
    )
    .join("\\s+");

  return new RegExp(pattern, "u");
}

export function expectPdfTextToContain(actual: string, expected: string): void {
  if (!expectedTextPattern(expected).test(actual)) {
    throw new Error(
      `Expected PDF text to contain "${expected}" with word boundaries preserved; received "${normalizePdfText(actual)}"`,
    );
  }
}

export function expectPdfTextNotToContain(actual: string, expected: string): void {
  if (expectedTextPattern(expected).test(actual)) {
    throw new Error(`Expected PDF text not to contain "${expected}"`);
  }
}
