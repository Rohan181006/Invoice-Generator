import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance(rgb: [number, number, number]): number {
  const c = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
}

function contrastRatio(c1: [number, number, number], c2: [number, number, number]): number {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const LIGHT = {
  canvas: "#F7F5F7",
  soft: "#F1EDF2",
  base: "#FFFFFF",
  text: "#251F32",
  secondary: "#625A6B",
  action: "#8E0D3C",
  actionHover: "#71102F",
  onAction: "#FFFFFF",
  actionSubtle: "#F5E4EA",
  rail: "#1D1842",
  railText: "#EBE4EF",
  selected: "#FDA1A2",
  selectedText: "#1D1842",
  border: "#796B80",
  success: "#14614A",
  successBg: "#E6F4ED",
  warning: "#7D461F",
  warningBg: "#FFF0DD",
  error: "#582633",
  errorBg: "#FCEBEA",
  info: "#654870",
  infoBg: "#F0EAF3",
} as const;

const DARK = {
  canvas: "#18151F",
  base: "#241F2B",
  soft: "#302936",
  text: "#F4EFF3",
  secondary: "#C6BBC9",
  action: "#FDA1A2",
  actionHover: "#FFBAC0",
  onAction: "#1D1842",
  rail: "#1D1842",
  railText: "#DDD1E5",
  selected: "#49263D",
  selectedText: "#FDA1A2",
  border: "#A397A9",
  success: "#A4E6C8",
  successBg: "#1A4039",
  warning: "#FFCE9B",
  warningBg: "#4A342E",
  error: "#FFC4C1",
  errorBg: "#3F252C",
  info: "#DFCDE9",
  infoBg: "#382D42",
} as const;

describe("Option C palette WCAG AA contrast", () => {
  it("meets >= 4.5:1 for text/background pairs in light mode", () => {
    const pairs: Array<[string, string, string]> = [
      ["Primary text on canvas", LIGHT.text, LIGHT.canvas],
      ["Primary text on base", LIGHT.text, LIGHT.base],
      ["Secondary text on canvas", LIGHT.secondary, LIGHT.canvas],
      ["Secondary text on base", LIGHT.secondary, LIGHT.base],
      ["Secondary text on soft", LIGHT.secondary, LIGHT.soft],
      ["On-action on action", LIGHT.onAction, LIGHT.action],
      ["On-action on action hover", LIGHT.onAction, LIGHT.actionHover],
      ["Primary text on action-subtle", LIGHT.text, LIGHT.actionSubtle],
      ["Rail text on rail", LIGHT.railText, LIGHT.rail],
      ["Selected text on selected nav", LIGHT.selectedText, LIGHT.selected],
      ["Success on success bg", LIGHT.success, LIGHT.successBg],
      ["Warning on warning bg", LIGHT.warning, LIGHT.warningBg],
      ["Error on error bg", LIGHT.error, LIGHT.errorBg],
      ["Info on info bg", LIGHT.info, LIGHT.infoBg],
    ];

    for (const [label, fg, bg] of pairs) {
      expect(contrastRatio(hexToRgb(fg), hexToRgb(bg)), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 4.5:1 for text/background pairs in dark mode", () => {
    const pairs: Array<[string, string, string]> = [
      ["Primary text on canvas", DARK.text, DARK.canvas],
      ["Primary text on base", DARK.text, DARK.base],
      ["Secondary text on canvas", DARK.secondary, DARK.canvas],
      ["Secondary text on base", DARK.secondary, DARK.base],
      ["Secondary text on soft", DARK.secondary, DARK.soft],
      ["On-action on action", DARK.onAction, DARK.action],
      ["On-action on action hover", DARK.onAction, DARK.actionHover],
      ["Rail text on rail", DARK.railText, DARK.rail],
      ["Selected text on selected nav", DARK.selectedText, DARK.selected],
      ["Success on success bg", DARK.success, DARK.successBg],
      ["Warning on warning bg", DARK.warning, DARK.warningBg],
      ["Error on error bg", DARK.error, DARK.errorBg],
      ["Info on info bg", DARK.info, DARK.infoBg],
    ];

    for (const [label, fg, bg] of pairs) {
      expect(contrastRatio(hexToRgb(fg), hexToRgb(bg)), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 3:1 for input borders and UI controls in both modes", () => {
    const lightPairs: Array<[string, string, string]> = [
      ["Light interaction border on base", LIGHT.border, LIGHT.base],
      ["Light interaction border on canvas", LIGHT.border, LIGHT.canvas],
    ];
    const darkPairs: Array<[string, string, string]> = [
      ["Dark interaction border on base", DARK.border, DARK.base],
      ["Dark interaction border on canvas", DARK.border, DARK.canvas],
      ["Dark interaction border on soft", DARK.border, DARK.soft],
    ];

    for (const [label, fg, bg] of [...lightPairs, ...darkPairs]) {
      expect(contrastRatio(hexToRgb(fg), hexToRgb(bg)), label).toBeGreaterThanOrEqual(3);
    }
  });
});
