import { describe, expect, it } from "vitest";
import { workerSecretMatches } from "@/lib/drive/worker-auth";

describe("Drive worker request authentication", () => {
  it("accepts only matching non-empty worker secrets", () => {
    expect(workerSecretMatches("shared-secret", "shared-secret")).toBe(true);
    expect(workerSecretMatches("wrong-secret", "shared-secret")).toBe(false);
    expect(workerSecretMatches("", "shared-secret")).toBe(false);
    expect(workerSecretMatches("shared-secret", "")).toBe(false);
  });
});
