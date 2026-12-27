import { describe, expect, it } from "vitest";
import {
  decryptDriveRefreshToken,
  encryptDriveRefreshToken,
} from "@/lib/drive/crypto";

const key = Buffer.alloc(32, 0x7a).toString("base64");

describe("Drive refresh-token encryption", () => {
  it("round-trips a token and uses a fresh IV for every encryption", () => {
    const first = encryptDriveRefreshToken("refresh-token-value", key);
    const second = encryptDriveRefreshToken("refresh-token-value", key);

    expect(decryptDriveRefreshToken(first, key)).toBe("refresh-token-value");
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toContain("refresh-token-value");
  });

  it("rejects keys that do not decode to 32 bytes", () => {
    expect(() => encryptDriveRefreshToken("refresh-token-value", Buffer.alloc(31).toString("base64"))).toThrow(
      "Drive token encryption key must decode to exactly 32 bytes",
    );
  });

  it("rejects a token encrypted with a different key", () => {
    const encrypted = encryptDriveRefreshToken("refresh-token-value", key);
    const wrongKey = Buffer.alloc(32, 0x7b).toString("base64");

    expect(() => decryptDriveRefreshToken(encrypted, wrongKey)).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptDriveRefreshToken("refresh-token-value", key);
    const tampered = {
      ...encrypted,
      ciphertext: `${encrypted.ciphertext.slice(0, -2)}AA`,
    };

    expect(() => decryptDriveRefreshToken(tampered, key)).toThrow();
  });

  it("rejects empty tokens", () => {
    expect(() => encryptDriveRefreshToken("  ", key)).toThrow("Drive refresh token cannot be empty");
  });
});
