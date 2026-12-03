import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

function mix(a: string, b: string, pctA: number): [number, number, number] {
  const ra = hexToRgb(a);
  const rb = hexToRgb(b);
  const w = pctA / 100;
  return [0, 1, 2].map((i) => Math.round((ra[i] ?? 0) * w + (rb[i] ?? 0) * (1 - w))) as [
    number,
    number,
    number,
  ];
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

const CANDLE = "#EFE9D7";
const CORAL = "#7D2826";
const LEAF = "#898861";
const JUNIPER = "#343723";
const WHITE = "#FFFFFF";
const BLACK = "#000000";

describe("4-color palette WCAG AA contrast", () => {
  it("meets >= 4.5:1 for all text/background pairs in light mode", () => {
    const lightCard = mix(CANDLE, WHITE, 50);
    const lightPanel = mix(CANDLE, LEAF, 90);
    const lightPrimarySoft = mix(LEAF, CANDLE, 25);
    const lightMuted = mix(JUNIPER, CANDLE, 75);
    const lightHover = mix(CORAL, JUNIPER, 85);
    const lightPromoTo = mix(JUNIPER, LEAF, 65);

    const textPairs: Array<[string, [number, number, number], [number, number, number]]> = [
      ["Juniper on Candle bg", hexToRgb(JUNIPER), hexToRgb(CANDLE)],
      ["Juniper on Card", hexToRgb(JUNIPER), lightCard],
      ["Juniper on Panel", hexToRgb(JUNIPER), lightPanel],
      ["Juniper on Primary Soft", hexToRgb(JUNIPER), lightPrimarySoft],
      ["Muted on Card", lightMuted, lightCard],
      ["Muted on Candle bg", lightMuted, hexToRgb(CANDLE)],
      ["Muted on Panel", lightMuted, lightPanel],
      ["Candle on Coral primary", hexToRgb(CANDLE), hexToRgb(CORAL)],
      ["Candle on Coral hover", hexToRgb(CANDLE), lightHover],
      ["Candle on Juniper promo", hexToRgb(CANDLE), hexToRgb(JUNIPER)],
      ["Candle on Promo-to", hexToRgb(CANDLE), lightPromoTo],
      ["Coral on Card", hexToRgb(CORAL), lightCard],
      ["Coral on Candle", hexToRgb(CORAL), hexToRgb(CANDLE)],
    ];

    for (const [label, fg, bg] of textPairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 4.5:1 for all text/background pairs in dark mode", () => {
    const darkBg = mix(JUNIPER, BLACK, 72);
    const darkPanel = mix(JUNIPER, BLACK, 85);
    const darkSidebar = mix(JUNIPER, BLACK, 80);
    const darkCard = hexToRgb(JUNIPER);
    const darkPrimarySoft = mix(LEAF, JUNIPER, 30);
    const darkMuted = mix(CANDLE, JUNIPER, 75);
    const darkPrimaryHover = mix(CANDLE, LEAF, 88);

    const textPairs: Array<[string, [number, number, number], [number, number, number]]> = [
      ["Candle on Dark bg", hexToRgb(CANDLE), darkBg],
      ["Candle on Juniper card", hexToRgb(CANDLE), darkCard],
      ["Candle on Dark panel", hexToRgb(CANDLE), darkPanel],
      ["Candle on Dark sidebar", hexToRgb(CANDLE), darkSidebar],
      ["Candle on Dark primary-soft", hexToRgb(CANDLE), darkPrimarySoft],
      ["Dark muted on Juniper card", darkMuted, darkCard],
      ["Dark muted on Dark bg", darkMuted, darkBg],
      ["Dark muted on Dark sidebar", darkMuted, darkSidebar],
      ["Juniper on Candle primary", hexToRgb(JUNIPER), hexToRgb(CANDLE)],
      ["Juniper on Candle hover", hexToRgb(JUNIPER), darkPrimaryHover],
      ["Candle on Coral fill", hexToRgb(CANDLE), hexToRgb(CORAL)],
    ];

    for (const [label, fg, bg] of textPairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets >= 3:1 for input borders and UI controls in both modes", () => {
    const lightCard = mix(CANDLE, WHITE, 50);
    const darkBg = mix(JUNIPER, BLACK, 72);
    expect(contrastRatio(hexToRgb(LEAF), lightCard)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(hexToRgb(LEAF), hexToRgb(CANDLE))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(hexToRgb(LEAF), hexToRgb(JUNIPER))).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(hexToRgb(LEAF), darkBg)).toBeGreaterThanOrEqual(3);
  });
});
