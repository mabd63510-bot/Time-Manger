import { test, expect } from "@playwright/test";
import { demoSlugs, openScreen, screens, screenshotPath } from "./helpers";

for (const s of screens) {
  test(`route ${s.path} loads with heading and screenshot`, async ({ page }, info) => {
    await openScreen(page, s.path, s.heading);
    // The global "Demo data" label is gone: only demo screens and demo widgets carry it.
    await expect(page.getByRole("banner").getByText("Demo data")).toHaveCount(0);
    if (demoSlugs.has(s.slug) || s.slug === "dashboard") {
      await expect(page.getByRole("main").getByText("Demo data").first()).toBeVisible();
    } else {
      await expect(page.getByRole("main").getByText("Demo data")).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "Open ASTA assistant" })).toBeVisible();
    await page.waitForTimeout(300); // let data and the calendar settle
    await page.screenshot({ path: screenshotPath(info, s.slug) });
  });
}
