import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";
import { fillRequiredShipment } from "./helpers/shipment";

function srgbChannel(value255: number): number {
  const srgb = value255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function contrastRatio(rgbA: [number, number, number], rgbB: [number, number, number]): number {
  const lumA =
    0.2126 * srgbChannel(rgbA[0]) + 0.7152 * srgbChannel(rgbA[1]) + 0.0722 * srgbChannel(rgbA[2]);
  const lumB =
    0.2126 * srgbChannel(rgbB[0]) + 0.7152 * srgbChannel(rgbB[1]) + 0.0722 * srgbChannel(rgbB[2]);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

async function resolveCssColorRgb(
  page: import("@playwright/test").Page,
  cssExpr: string,
): Promise<[number, number, number]> {
  return page.evaluate((expr) => {
    const el = document.createElement("div");
    el.style.color = expr;
    document.body.appendChild(el);
    const computed = getComputedStyle(el).color;
    el.remove();
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000000";
    ctx.fillStyle = computed;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0] as [number, number, number];
  }, cssExpr);
}

async function collectAxeViolations(page: import("@playwright/test").Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      page: label,
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
    }));
}

test.describe("Accessibility (WCAG 2.1 AA), keyboard focus, ARIA, and theme token contrast", () => {
  test("passes axe-core checks on public auth and authenticated pages in light and dark mode", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const allViolations: Array<{
      page: string;
      id: string;
      impact: string | null | undefined;
      help: string;
      nodes: string[];
    }> = [];

    // Public routes
    for (const route of ["/sign-in", "/sign-up", "/forgot-password", "/verify-code"]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      allViolations.push(...(await collectAxeViolations(page, `${route} (light)`)));
    }

    // Authenticated routes in light & dark mode
    const tag = `a11y-${Date.now()}`;
    await signInSeededUserViaUi(page, {
      companyName: `A11y Co ${tag}`,
      name: "A11y Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost<{ recipient: { id: string } }>(page, "/api/recipients", {
      name: "A11y Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "a11y@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    const appRoutes = [
      "/dashboard",
      "/invoices",
      "/invoices/new",
      "/particulars",
      "/recipients",
      "/settings/company",
      "/tax-bill",
      "/payments",
      `/payments?recipientId=${encodeURIComponent(recRes.json.recipient.id)}`,
    ];

    for (const route of appRoutes) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      allViolations.push(...(await collectAxeViolations(page, `${route} (light)`)));
    }

    // Switch to dark mode and re-audit
    const toggle = page.getByRole("switch", { name: "Toggle dark mode" }).or(
      page.getByRole("button", { name: "Toggle dark mode" }),
    );
    await toggle.first().click();
    await expect(page.locator("html")).toHaveClass(/dark/);

    for (const route of appRoutes) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      allViolations.push(...(await collectAxeViolations(page, `${route} (dark)`)));
    }

    expect(allViolations).toEqual([]);
  });

  test("supports keyboard focus and dialog Escape restoration", async ({
    page,
  }) => {
    // Google sign-in remains reachable by keyboard.
    await page.goto("/sign-in");
    const googleButton = page.getByRole("button", { name: "Continue with Google" });
    await googleButton.focus();
    await expect(googleButton).toBeFocused();

    const tag = `kbd-${Date.now()}`;
    await signInSeededUserViaUi(page, {
      companyName: `Kbd Co ${tag}`,
      name: "Kbd Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost(page, "/api/recipients", {
      name: "Kbd Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "kbd@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    // Keyboard Escape closes Remove confirmation modal cleanly
    await page.goto("/invoices/new");
    await page.locator("#recipientSelect").click();
    await page.getByRole("option", { name: "Kbd Client" }).click();
    await fillRequiredShipment(page);
    await page.getByRole("button", { name: "Continue to particulars" }).click();
    await page.getByRole("button", { name: "Add Item" }).click();
    const particulars = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Particulars", exact: true }),
    });
    const removeBtn = particulars.getByRole("button", { name: "Remove" }).first();
    await removeBtn.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Remove item?")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Remove item?")).toHaveCount(0);
  });

  test("verifies WCAG AA contrast ratios for CSS palette tokens in light and dark mode", async ({
    page,
  }) => {
    await page.goto("/sign-in");

    async function checkModeTokens(modeName: "light" | "dark") {
      const pairs: Array<[string, string, number]> = [
        ["var(--foreground)", "var(--background)", 4.5],
        ["var(--foreground)", "var(--card)", 4.5],
        ["var(--heading)", "var(--card)", 4.5],
        ["var(--muted-foreground)", "var(--card)", 4.5],
        ["var(--primary-foreground)", "var(--primary)", 4.5],
        ["var(--input)", "var(--card)", 3.0],
      ];

      const failures: Array<{ mode: string; pair: string; ratio: number; min: number }> = [];
      for (const [fg, bg, min] of pairs) {
        const fgRgb = await resolveCssColorRgb(page, fg);
        const bgRgb = await resolveCssColorRgb(page, bg);
        const ratio = Number(contrastRatio(fgRgb, bgRgb).toFixed(2));
        if (ratio < min) {
          failures.push({ mode: modeName, pair: `${fg} on ${bg}`, ratio, min });
        }
      }
      expect(failures).toEqual([]);
    }

    await checkModeTokens("light");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await checkModeTokens("dark");
  });
});
