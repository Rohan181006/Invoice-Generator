import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LEGAL_DOCUMENTS, LEGAL_PLACEHOLDERS } from "@/legal.config";
import {
  assertNoLegalPlaceholders,
  findRemainingPlaceholders,
  getAllCurrentLegalDocuments,
  getLegalDocument,
  substituteLegalPlaceholders,
} from "@/lib/legal/documents";
import { maskBankAccountNumber } from "@/lib/privacy/mask";
import { onboardingProfileSchema } from "@/schemas/tenant";
import { VALID_COMPANY_FIXTURE } from "./fixtures/invoice-fixtures";

describe("Legal documents, placeholders, build check, and masking", () => {
  it("loads all current legal documents and archived v1.0 versions", () => {
    const docs = getAllCurrentLegalDocuments();
    expect(docs).toHaveLength(6);

    for (const slug of ["terms", "privacy", "dpa", "subprocessors", "cookies", "security"] as const) {
      const doc = getLegalDocument(slug, "v1.0");
      expect(doc).not.toBeNull();
      expect(doc?.version).toBe("1.0");
      expect(doc?.parsed.title.length).toBeGreaterThan(3);
      expect(doc?.parsed.headings.length).toBeGreaterThan(0);
    }
  });

  it("detects remaining [[...]] placeholders and fails assertNoLegalPlaceholders", () => {
    const sample = substituteLegalPlaceholders("Entity: {{COMPANY_LEGAL_NAME}}, City: {{GOVERNING_COURT_CITY}}");
    expect(findRemainingPlaceholders(sample)).toEqual([
      "[[COMPANY_LEGAL_NAME]]",
      "[[GOVERNING_COURT_CITY]]",
    ]);

    expect(() =>
      assertNoLegalPlaceholders([{ label: "terms", content: sample }]),
    ).toThrow(/Unresolved legal placeholders detected/);

    const resolved = substituteLegalPlaceholders("Entity: {{COMPANY_LEGAL_NAME}}", {
      ...LEGAL_PLACEHOLDERS,
      COMPANY_LEGAL_NAME: "SR International Pvt Ltd",
    });
    expect(findRemainingPlaceholders(resolved)).toEqual([]);
    expect(() =>
      assertNoLegalPlaceholders([{ label: "terms", content: resolved }]),
    ).not.toThrow();
  });

  it("fails the production build placeholder script when [[...]] placeholders remain", () => {
    const scriptPath = path.join(process.cwd(), "scripts", "check-legal-placeholders.mjs");
    expect(fs.existsSync(scriptPath)).toBe(true);

    let failed = false;
    try {
      execFileSync(process.execPath, [scriptPath], {
        env: { ...process.env, ALLOW_LEGAL_PLACEHOLDERS: "0" },
        stdio: "pipe",
      });
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
  });

  it("requires DPA acceptance and signer name in onboardingProfileSchema", () => {
    const withoutDpa = onboardingProfileSchema.safeParse({
      ...VALID_COMPANY_FIXTURE,
      acceptDpa: false,
      dpaSignerName: "Rohan",
    });
    expect(withoutDpa.success).toBe(false);

    const withoutSigner = onboardingProfileSchema.safeParse({
      ...VALID_COMPANY_FIXTURE,
      acceptDpa: true,
      dpaSignerName: "",
    });
    expect(withoutSigner.success).toBe(false);

    const valid = onboardingProfileSchema.safeParse({
      ...VALID_COMPANY_FIXTURE,
      acceptDpa: true,
      dpaSignerName: "Rohan Sharma",
    });
    expect(valid.success).toBe(true);
  });

  it("masks bank account numbers cleanly outside invoices", () => {
    expect(maskBankAccountNumber("123456789012")).toBe("••••••••9012");
    expect(maskBankAccountNumber("1234")).toBe("••••");
    expect(maskBankAccountNumber("")).toBe("");
    expect(Object.keys(LEGAL_DOCUMENTS)).toContain("dpa");
  });
});
