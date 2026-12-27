import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createDriveOAuthStateMaterial } from "@/lib/drive/oauth";

describe("Drive OAuth PKCE state", () => {
  it("creates random state and a valid SHA-256 code challenge", () => {
    const first = createDriveOAuthStateMaterial();
    const second = createDriveOAuthStateMaterial();

    expect(first.state).not.toBe(second.state);
    expect(first.codeVerifier).not.toBe(second.codeVerifier);
    expect(first.codeChallenge).toBe(
      createHash("sha256").update(first.codeVerifier).digest("base64url"),
    );
    expect(first.state).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });
});
