import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp } from "@/lib/auth/request-security";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("client IP resolution", () => {
  it("uses Netlify's validated client IP instead of forwarded headers", () => {
    vi.stubEnv("NETLIFY", "true");

    const headers = new Headers({
      "x-nf-client-connection-ip": "203.0.113.17",
      "x-forwarded-for": "198.51.100.82, 10.0.0.1",
      "x-real-ip": "198.51.100.91",
    });

    expect(clientIp(headers)).toBe("203.0.113.17");
  });

  it("does not fall back to client-controlled forwarding headers on Netlify", () => {
    vi.stubEnv("NETLIFY", "true");

    expect(
      clientIp(
        new Headers({
          "x-nf-client-connection-ip": "203.0.113.999",
          "x-forwarded-for": "198.51.100.82",
          "x-real-ip": "198.51.100.91",
        }),
      ),
    ).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.82" }))).toBe("unknown");
  });

  it("does not trust forwarding headers in non-Netlify production", () => {
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("NODE_ENV", "production");

    expect(
      clientIp(
        new Headers({
          "x-forwarded-for": "198.51.100.82",
          "x-real-ip": "198.51.100.91",
        }),
      ),
    ).toBe("unknown");
  });

  it("keeps explicit local development header behavior", () => {
    vi.stubEnv("NETLIFY", "");
    vi.stubEnv("NODE_ENV", "development");

    expect(
      clientIp(
        new Headers({
          "x-forwarded-for": "127.0.0.1, 10.0.0.1",
          "x-real-ip": "127.0.0.2",
        }),
      ),
    ).toBe("127.0.0.1");
  });
});
