export const DEFAULT_ACCENT_COLOR = "#1D4ED8";
export const ACCENT_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
export const MIN_ACCENT_CONTRAST = 4.5;

export function isAccentColor(value: string): boolean {
  return ACCENT_COLOR_PATTERN.test(value);
}

function toRgb(hex: string): [number, number, number] | null {
  if (!isAccentColor(hex)) {
    return null;
  }
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function toHex([red, green, blue]: [number, number, number]): string {
  return `#${[red, green, blue]
    .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0"))
    .join("")}`.toUpperCase();
}

function relativeLuminance(hex: string): number | null {
  const rgb = toRgb(hex);
  if (!rgb) {
    return null;
  }
  const [red, green, blue] = rgb.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
}

/** WCAG contrast ratio of the accent against white text. */
export function accentContrastWithWhite(hex: string): number {
  const luminance = relativeLuminance(hex);
  if (luminance === null) {
    return 0;
  }
  return (1.05) / (luminance + 0.05);
}

export function hasAccentContrast(hex: string): boolean {
  return accentContrastWithWhite(hex) >= MIN_ACCENT_CONTRAST;
}

/** Same-hue darker suggestion that reaches WCAG AA for white text. */
export function suggestDarkerAccent(hex: string): string {
  const rgb = toRgb(hex);
  if (!rgb) {
    return DEFAULT_ACCENT_COLOR;
  }
  let candidate = rgb;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const next = candidate.map((channel) => Math.floor(channel * 0.92)) as [
      number,
      number,
      number,
    ];
    candidate = next;
    const value = toHex(candidate);
    if (hasAccentContrast(value)) {
      return value;
    }
  }
  return toHex([0, 0, 0]);
}
