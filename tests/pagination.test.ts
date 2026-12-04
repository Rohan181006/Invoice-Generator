import { describe, expect, it } from "vitest";
import {
  normalizePage,
  normalizePageSize,
  parsePaginationNumber,
} from "@/lib/pagination";

describe("pagination normalization", () => {
  it("falls back instead of producing NaN for malformed query values", () => {
    expect(parsePaginationNumber("abc", 1)).toBe(1);
    expect(parsePaginationNumber("", 1)).toBe(1);
    expect(parsePaginationNumber(null, 7)).toBe(7);
    expect(parsePaginationNumber("Infinity", 3)).toBe(3);
    expect(parsePaginationNumber("2", 1)).toBe(2);
  });

  it("clamps pages and page sizes to safe bounds", () => {
    expect(normalizePage(Number.NaN)).toBe(1);
    expect(normalizePage(-5)).toBe(1);
    expect(normalizePage(2.9)).toBe(2);
    expect(normalizePageSize(Number.NaN)).toBe(20);
    expect(normalizePageSize(0)).toBe(1);
    expect(normalizePageSize(500)).toBe(100);
  });
});
