import { describe, expect, it } from "vitest";
import { readJsonBody } from "@/lib/api/json";
import { assertAllowedImage } from "@/lib/security/image-validation";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);

describe("image upload validation", () => {
  it("accepts a valid PNG buffer", () => {
    expect(() => assertAllowedImage(png, "image/png")).not.toThrow();
  });

  it("rejects mismatched MIME types and invalid signatures", () => {
    expect(() => assertAllowedImage(png, "image/jpeg")).toThrow();
    expect(() => assertAllowedImage(Buffer.from("not an image"), "image/png")).toThrow();
  });
});

describe("JSON body limits", () => {
  it("parses a valid JSON body", async () => {
    const request = new Request("http://localhost/api", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });
    await expect(readJsonBody(request, 64)).resolves.toEqual({ ok: true });
  });

  it("rejects oversized and malformed bodies", async () => {
    const oversized = new Request("http://localhost/api", {
      method: "POST",
      body: "x".repeat(100),
    });
    await expect(readJsonBody(oversized, 32)).rejects.toThrow("Request body is too large");

    const malformed = new Request("http://localhost/api", {
      method: "POST",
      body: "{bad json",
    });
    await expect(readJsonBody(malformed, 64)).rejects.toThrow("Invalid JSON body");
  });
});
