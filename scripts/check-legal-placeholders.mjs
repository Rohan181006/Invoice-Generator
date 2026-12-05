import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.cwd();
const PLACEHOLDER_REGEX =
  /\[\[[A-Z0-9_]+\]\]|\{\{[A-Z0-9_]+\}\}/g;

export function scanLegalPlaceholders(rootDir = ROOT) {
  const issues = [];

  const configPath = path.join(rootDir, "legal.config.ts");
  const placeholderMap = {};

  if (fs.existsSync(configPath)) {
    const configSource = fs.readFileSync(configPath, "utf8");
    const entryRegex = /^\s*([A-Z0-9_]+)\s*:\s*["']([^"']*)["']\s*,?/gm;
    for (const match of configSource.matchAll(entryRegex)) {
      const key = match[1];
      const value = match[2];
      placeholderMap[key] = value;
      const found = Array.from(new Set(value.match(PLACEHOLDER_REGEX) ?? []));
      if (found.length > 0) {
        issues.push({ source: `legal.config.ts (${key})`, placeholders: found });
      }
    }
  }

  const legalDir = path.join(rootDir, "content", "legal");
  if (fs.existsSync(legalDir)) {
    for (const file of fs.readdirSync(legalDir)) {
      if (!file.endsWith(".md")) continue;
      const raw = fs.readFileSync(path.join(legalDir, file), "utf8");
      const resolved = raw.replace(/\{\{([A-Z0-9_]+)\}\}/g, (full, key) =>
        key in placeholderMap ? placeholderMap[key] : full,
      );
      const found = Array.from(new Set(resolved.match(PLACEHOLDER_REGEX) ?? []));
      if (found.length > 0) {
        issues.push({ source: `content/legal/${file}`, placeholders: found });
      }
    }
  }

  return issues;
}

const isCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const issues = scanLegalPlaceholders(ROOT);
  if (issues.length > 0) {
    const summary = issues
      .map((item) => `  - ${item.source}: ${item.placeholders.join(", ")}`)
      .join("\n");

    if (process.env.DEPLOYMENT_MODE?.trim().toUpperCase() === "PRIVATE") {
      console.warn("[legal-check] Skipping placeholder gate because DEPLOYMENT_MODE=PRIVATE.");
      process.exit(0);
    }

    if (process.env.ALLOW_LEGAL_PLACEHOLDERS === "1") {
      console.warn(
        `[legal-check] Continuing pre-launch build because ALLOW_LEGAL_PLACEHOLDERS=1. Remaining placeholders:\n${summary}`,
      );
      process.exit(0);
    }

    console.error(
      `[legal-check] Production build blocked: unresolved legal placeholders remain:\n${summary}\nReplace all [[...]] placeholders in legal.config.ts before building for production.`,
    );
    process.exit(1);
  }
  console.log("[legal-check] All legal placeholders verified resolved.");
}
