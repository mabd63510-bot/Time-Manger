import { test, expect } from "@playwright/test";
import { openScreen, screens, screenshotPath } from "./helpers";

for (const s of screens) {
  test(`route ${s.path} loads with heading and screenshot`, async ({ page }, info) => {
    await openScreen(page, s.path, s.heading);
    // No screen shows synthetic demo data any more.
    await expect(page.getByText("Demo data")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open ASTA assistant" })).toBeVisible();
    await page.waitForTimeout(300); // let data and the calendar settle
    await page.screenshot({ path: screenshotPath(info, s.slug) });
  });
}
