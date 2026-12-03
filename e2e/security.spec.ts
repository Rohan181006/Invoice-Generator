import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";

test.describe("Browser security, auth bypass, headers, cookies, open redirect, and XSS", () => {
  test("blocks unauthenticated browser access to protected routes and APIs", async ({ page }) => {
    for (const route of ["/dashboard", "/invoices", "/recipients", "/settings/company", "/tax-bill"]) {
      await page.goto(route);
      await page.waitForURL((url) => url.pathname === "/sign-in" || url.pathname === "/login", {
        timeout: 15000,
      });
    }

    for (const apiPath of ["/api/invoices", "/api/recipients", "/api/company/profile", "/api/tax-bill"]) {
      const res = await page.request.get(apiPath, { maxRedirects: 0 });
      expect(res.status()).toBe(401);
    }
  });

  test("verifies security response headers including CSP, X-Frame-Options, nosniff, Referrer-Policy, HSTS", async ({
    page,
  }) => {
    const res = await page.request.get("/sign-in");
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(headers["referrer-policy"]).toBeTruthy();
    expect(headers["strict-transport-security"]).toBeTruthy();
    expect(headers["content-security-policy"]).toBeTruthy();
  });

  test("enforces HttpOnly and SameSite cookie flags, blocks open redirects, and escapes stored XSS across pages", async ({
    page,
    context,
    browserName,
  }) => {
    const tag = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `${tag}@example.com`;
    const password = "StrongPassword1!";

    const setCookieHeaders: string[] = [];
    page.on("response", async (res) => {
      if (res.url().includes("/api/auth/callback/credentials")) {
        const headers = await res.headersArray();
        for (const h of headers) {
          if (h.name.toLowerCase() === "set-cookie" && h.value.includes("session-token=")) {
            setCookieHeaders.push(h.value);
          }
        }
      }
    });

    await signInSeededUserViaUi(page, {
      companyName: `Sec Co ${tag}`,
      name: "Security Owner",
      email,
      password,
    });

    // Session cookie flags check: verify wire Set-Cookie across all browsers, plus cookie jar flags
    expect(setCookieHeaders.length).toBeGreaterThan(0);
    expect(setCookieHeaders.some((h) => /HttpOnly/i.test(h) && /SameSite=Lax/i.test(h))).toBe(true);

    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name.includes("session-token"));
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.httpOnly).toBe(true);
    if (browserName !== "webkit") {
      // Playwright WebKit on Windows reports "None" in context.cookies() for HTTP localhost SameSite=Lax cookies
      expect(sessionCookie?.sameSite).toBe("Lax");
    }

    // Stored XSS payload in recipient name & invoice particulars
    let dialogFired = false;
    page.on("dialog", async (d) => {
      dialogFired = true;
      await d.dismiss();
    });

    const xssPayload = `Acme <img src=x onerror="window.__xss=1"> & "Quotes"`;
    const recRes = await apiPost(page, "/api/recipients", {
      name: xssPayload,
      address: {
        line1: "<script>window.__xss=2</script>Street 1",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "xss@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    await page.goto("/recipients");
    await expect(page.getByText(/Quotes/).first()).toBeVisible();
    await page.goto("/invoices/new");
    await page.goto("/dashboard");
    const xssEval = await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss);
    expect(xssEval).toBeUndefined();
    expect(dialogFired).toBe(false);

    // Open redirect check after sign out
    await context.clearCookies();
    await page.goto("/sign-in?callbackUrl=https://evil.attacker.com&redirect=https://evil.attacker.com");
    await page.getByLabel("Email").fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL((url) => new URL(url.toString()).hostname !== "evil.attacker.com", {
      timeout: 15000,
    });
    expect(new URL(page.url()).hostname).not.toBe("evil.attacker.com");
  });
});
