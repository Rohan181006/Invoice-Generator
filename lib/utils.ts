import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Keep only digits and at most one decimal point for free-form integer/decimal typing. */
export function sanitizeNumericInput(raw: string, allowDecimal = true): string {
  let result = "";
  let seenDot = false;
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      result += ch;
    } else if (allowDecimal && ch === "." && !seenDot) {
      seenDot = true;
      result += ".";
    }
  }
  return result;
}

export function parseNumericInput(value: unknown): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }
  const str = String(value ?? "").trim();
  if (!str || str === ".") {
    return 0;
  }
  const parsed = Number(str);
  return Number.isFinite(parsed) ? parsed : 0;
}
