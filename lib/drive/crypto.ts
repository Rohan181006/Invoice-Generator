import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type EncryptedDriveRefreshToken = {
  ciphertext: string;
  iv: string;
  authTag: string;
};

function decodeKey(key: string): Buffer {
  const normalized = key.trim();
  const decoded = Buffer.from(normalized, "base64");
  const canonical = decoded.toString("base64").replace(/=+$/, "");
  if (
    decoded.length !== 32 ||
    canonical !== normalized.replace(/=+$/, "") ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)
  ) {
    throw new Error("Drive token encryption key must decode to exactly 32 bytes");
  }
  return decoded;
}

export function encryptDriveRefreshToken(
  token: string,
  key: string,
): EncryptedDriveRefreshToken {
  if (!token.trim()) {
    throw new Error("Drive refresh token cannot be empty");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", decodeKey(key), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);

  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptDriveRefreshToken(
  value: EncryptedDriveRefreshToken,
  key: string,
): string {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    decodeKey(key),
    Buffer.from(value.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
