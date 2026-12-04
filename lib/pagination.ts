/**
 * Parse a numeric query-string value without ever producing NaN/Infinity.
 * `Number("abc")` is NaN, and `Math.max(1, Math.floor(NaN))` stays NaN,
 * which used to reach `.skip(NaN)` and fail the request with a 500.
 */
export function parsePaginationNumber(
  value: string | null | undefined,
  fallback: number,
): number {
  if (value === null || value === undefined) {
    return fallback;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function normalizePage(value: number | undefined, fallback = 1): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(1, Math.floor(value));
}

export function normalizePageSize(
  value: number | undefined,
  fallback = 20,
  max = 100,
): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(1, Math.floor(value)));
}
