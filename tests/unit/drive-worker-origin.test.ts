import { describe, expect, it } from "vitest";
import { getDriveWorkerOrigin } from "@/lib/drive/worker-auth";

describe("Drive worker origin", () => {
  it("uses the configured application origin for branch deploys", () => {
    expect(getDriveWorkerOrigin({
      AUTH_URL: "https://staging.example.com",
      URL: "https://production.example.com",
    })).toBe("https://staging.example.com");
  });

  it("falls back to the deploy URL before the site URL", () => {
    expect(getDriveWorkerOrigin({
      DEPLOY_PRIME_URL: "https://branch.example.com",
      URL: "https://production.example.com",
    })).toBe("https://branch.example.com");
    expect(getDriveWorkerOrigin({})).toBeUndefined();
  });
});
