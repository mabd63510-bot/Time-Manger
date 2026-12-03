import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { AXE_TAGS, openScreen, screens } from "./helpers";

const mobileScreens = new Set(["dashboard", "calendar", "tasks"]);

for (const s of screens) {
  test(`axe: ${s.slug} has no violations`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile" && !mobileScreens.has(s.slug), "mobile covers 3 screens");
    await openScreen(page, s.path, s.heading);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}

test("axe: dashboard with ASTA panel open", async ({ page }) => {
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("button", { name: "Open ASTA assistant" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: dashboard and calendar in Hebrew (RTL)", async ({ page }) => {
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("banner").getByRole("button", { name: "עברית" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  let results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.goto("/calendar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".fc")).toBeVisible();
  results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});
