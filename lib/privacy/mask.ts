/**
 * Mask a bank account number outside the invoice document itself so only the
 * last 4 characters remain visible in general UI, exports, or support views.
 */
export function maskBankAccountNumber(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }
  if (trimmed.length <= 4) {
    return "•".repeat(trimmed.length);
  }
  const visible = trimmed.slice(-4);
  return `${"•".repeat(Math.min(trimmed.length - 4, 10))}${visible}`;
}
