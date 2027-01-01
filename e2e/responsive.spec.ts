import { expect, test } from "@playwright/test";
import { apiPost, signInSeededUserViaUi } from "./helpers/control";

const VIEWPORTS = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "laptop-1024", width: 1024, height: 768 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "wide-1920", width: 1920, height: 1080 },
] as const;

test.describe("Responsive layout, overflow, mobile drawer, and touch target checks", () => {
  test("renders without horizontal overflow, clipped buttons, or undersized mobile touch targets across viewports", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const tag = `resp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    await signInSeededUserViaUi(page, {
      companyName: `Resp Co ${tag}`,
      name: "Resp Owner",
      email: `${tag}@example.com`,
      password: "StrongPassword1!",
    });

    const recRes = await apiPost(page, "/api/recipients", {
      name: "Resp Client",
      address: {
        line1: "1 Street",
        line2: "",
        city: "Delhi",
        state: "Delhi",
        stateCode: "07",
        pincode: "110001",
      },
      gstin: "",
      email: "resp@example.com",
      phone: "",
    });
    expect(recRes.status).toBe(201);

    const routes = ["/dashboard", "/invoices", "/invoices/new", "/particulars", "/recipients", "/settings/company"];
    const overflowViolations: string[] = [];
    const clippedViolations: string[] = [];
    const touchViolations: Array<{ route: string; label: string; w: number; h: number }> = [];

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of routes) {
        await page.goto(route);
        await page.waitForLoadState("networkidle");

        const metrics = await page.evaluate(() => {
          const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
          const clippedButtons: string[] = [];
          const smallTouchTargets: Array<{ label: string; w: number; h: number }> = [];

          const interactive = Array.from(
            document.querySelectorAll("button, a[href], input, select"),
          ) as HTMLElement[];

          for (const el of interactive) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (rect.width === 0 || rect.height === 0 || style.visibility === "hidden") continue;
            if (rect.right > window.innerWidth + 2 || rect.left < -2) {
              if (!el.closest("aside")) {
                clippedButtons.push(
                  `${el.tagName}:${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 24)}`,
                );
              }
            }
            if (window.innerWidth <= 400 && (el.tagName === "BUTTON" || el.tagName === "A")) {
              if (!el.closest("aside") && (rect.height < 40 || rect.width < 40)) {
                smallTouchTargets.push({
                  label: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 24),
                  w: Math.round(rect.width),
                  h: Math.round(rect.height),
                });
              }
            }
          }

          const overflowElements = docOverflow > 1
            ? Array.from(document.querySelectorAll("body *"))
                .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
                .slice(0, 12)
                .map((el) => `${el.tagName}.${String(el.className).slice(0, 100)} (${Math.round(el.getBoundingClientRect().right)}px)`)
            : [];
          return { docOverflow, clippedButtons, smallTouchTargets, overflowElements };
        });

        if (metrics.docOverflow > 1) {
          overflowViolations.push(`${route} @ ${vp.name}: +${metrics.docOverflow}px [${metrics.overflowElements.join(", ")}]`);
        }
        if (metrics.clippedButtons.length > 0) {
          clippedViolations.push(`${route} @ ${vp.name}: ${metrics.clippedButtons.join(", ")}`);
        }
        if (vp.width === 375) {
          for (const t of metrics.smallTouchTargets) {
            touchViolations.push({ route, ...t });
          }
        }
      }

      if (vp.width === 375) {
        await page.goto("/dashboard");
        await page.waitForLoadState("networkidle");
        const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
        await expect(menuBtn).toBeVisible();
        await menuBtn.click();
        await expect(page.getByRole("button", { name: "Close navigation menu" })).toBeVisible();
        await page.getByRole("button", { name: "Close navigation menu" }).click();
      }
    }

    expect.soft(overflowViolations, "Horizontal overflow").toEqual([]);
    expect.soft(clippedViolations, "Clipped interactive controls").toEqual([]);
    expect.soft(touchViolations, "Undersized <40px mobile touch targets").toEqual([]);
  });
});
