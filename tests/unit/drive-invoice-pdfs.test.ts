import { describe, expect, it } from "vitest";
import { classifyDriveUploadError } from "@/lib/drive/invoice-pdfs";

function googleError(status: number, message: string): Error {
  return Object.assign(new Error(message), {
    response: { status, data: { error: message } },
  });
}

describe("Drive invoice upload error classification", () => {
  it("classifies revoked refresh-token grants without returning provider text", () => {
    expect(classifyDriveUploadError(googleError(401, "invalid_grant: bearer-token-value"))).toBe(
      "AUTH_REVOKED",
    );
  });

  it("classifies permission and rate-limit responses", () => {
    expect(classifyDriveUploadError(googleError(403, "permission denied"))).toBe(
      "PERMISSION_DENIED",
    );
    expect(classifyDriveUploadError(googleError(429, "too many requests"))).toBe("RATE_LIMITED");
  });

  it("replaces arbitrary provider details with a safe category", () => {
    expect(classifyDriveUploadError(new Error("provider response included private data"))).toBe(
      "PROVIDER_UNAVAILABLE",
    );
  });
});
