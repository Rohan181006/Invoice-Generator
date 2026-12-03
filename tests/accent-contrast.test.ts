import { describe, expect, it } from "vitest";
import {
  accentContrastWithWhite,
  DEFAULT_ACCENT_COLOR,
  hasAccentContrast,
  suggestDarkerAccent,
} from "@/lib/company/accent";

describe("accent contrast", () => {
  it("treats the default accent as WCAG AA compatible with white text", () => {
    expect(hasAccentContrast(DEFAULT_ACCENT_COLOR)).toBe(true);
    expect(accentContrastWithWhite(DEFAULT_ACCENT_COLOR)).toBeGreaterThanOrEqual(4.5);
  });

  it("flags a light accent and suggests a darker AA-compatible shade", () => {
    const lightAccent = "#3B82F6";
    expect(hasAccentContrast(lightAccent)).toBe(false);
    const suggestion = suggestDarkerAccent(lightAccent);
    expect(suggestion).not.toBe(lightAccent);
    expect(hasAccentContrast(suggestion)).toBe(true);
  });

  it("handles invalid input safely", () => {
    expect(accentContrastWithWhite("not-a-color")).toBe(0);
    expect(suggestDarkerAccent("not-a-color")).toBe(DEFAULT_ACCENT_COLOR);
  });
});
