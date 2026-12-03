import { test, expect } from "@playwright/test";
import { openScreen, screens, screenshotPath } from "./helpers";

for (const s of screens) {
  test(`route ${s.path} loads with heading and screenshot`, async ({ page }, info) => {
    await openScreen(page, s.path, s.heading);
    await expect(page.getByRole("banner").getByText("Demo data")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open ASTA assistant" })).toBeVisible();
    await page.screenshot({ path: screenshotPath(info, s.slug) });
  });
}

test("tasks screen shows all five statuses and the missed-session case", async ({ page }) => {
  await openScreen(page, "/tasks", "Tasks");
  const labels = { pending: "Pending", in_progress: "In progress", completed: "Completed", missed: "Missed", canceled: "Canceled" };
  for (const [key, label] of Object.entries(labels)) {
    const badge = page.locator(`[data-status="${key}"]`).first();
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(label);
    await expect(badge.locator("svg")).toBeVisible();
  }
  await expect(page.getByText(/does not miss the deadline/)).toBeVisible();
});
