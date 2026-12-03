import { test, expect } from "@playwright/test";
import { openScreen, screenshotPath } from "./helpers";

test("switching to Hebrew sets dir=rtl and lang=he", async ({ page }, info) => {
  await openScreen(page, "/", "Dashboard");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByRole("banner").getByRole("button", { name: "עברית" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "he");
  await expect(page.getByRole("heading", { level: 1, name: "לוח בקרה" })).toBeVisible();
  await page.screenshot({ path: screenshotPath(info, "rtl-he") });

  await page.goto("/calendar");
  await expect(page.locator(".fc")).toBeVisible();
  await expect(page.locator(".fc")).toHaveClass(/fc-direction-rtl/);
  await page.screenshot({ path: screenshotPath(info, "rtl-he-calendar") });
});

test("Arabic sets dir=rtl and the choice persists across reloads", async ({ page }) => {
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("banner").getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
});
