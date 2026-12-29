export function normalizePdfText(text: string): string {
  return text.replace(/\s+/gu, "");
}

export function expectPdfTextToContain(actual: string, expected: string): void {
  const normalizedActual = normalizePdfText(actual);
  const normalizedExpected = normalizePdfText(expected);
  if (!normalizedActual.includes(normalizedExpected)) {
    throw new Error(
      `Expected PDF text to contain "${expected}" after whitespace normalization; received "${normalizedActual}"`,
    );
  }
}
