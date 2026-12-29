import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const PUBLIC_PAGES = ["/", "/login", "/signup", "/pricing", "/terms", "/privacy", "/refund"];

test.describe("Axe accessibility verification on main pages", () => {
  for (const route of PUBLIC_PAGES) {
    test(`has zero critical or serious axe violations on ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.waitForSelector("h1");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa"])
        .analyze();

      const criticalOrSerious = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious"
      );
      expect(
        criticalOrSerious,
        `Accessibility violations on ${route}: ${JSON.stringify(criticalOrSerious, null, 2)}`
      ).toEqual([]);
    });
  }
});
