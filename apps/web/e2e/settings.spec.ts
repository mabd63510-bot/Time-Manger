import { test, expect } from "@playwright/test";
import { getPrefs, openScreen } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("preferences persist after reload and drive the calendar", async ({ page, request }) => {
  const original = (await getPrefs(request)) as unknown as { timezone: string; week_start: string; default_slot_minutes: number; work_start: string };
  try {
    await openScreen(page, "/settings", "Settings");
    await page.getByLabel("Time zone").fill("Asia/Tokyo");
    await page.getByLabel("Week starts on").selectOption("sunday");
    await page.getByLabel("Default time block length").selectOption("15");
    await page.getByLabel("Work day starts").fill("07:30");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText("Preferences saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Time zone")).toHaveValue("Asia/Tokyo");
    await expect(page.getByLabel("Week starts on")).toHaveValue("sunday");
    await expect(page.getByLabel("Default time block length")).toHaveValue("15");
    await expect(page.getByLabel("Work day starts")).toHaveValue("07:30");

    // Week start and slot size come from the preferences, not from the UI language.
    await openScreen(page, "/calendar", "Calendar");
    await expect(page.getByRole("group", { name: "Time slot size" }).getByRole("button", { name: "15 min", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Month" }).click();
    await expect(page.locator(".fc-col-header-cell").first()).toHaveClass(/fc-day-sun/);
    expect(await getPrefs(request)).toMatchObject({ timezone: "Asia/Tokyo", week_start: "sunday", default_slot_minutes: 15 });
  } finally {
    await openScreen(page, "/settings", "Settings");
    await page.getByLabel("Time zone").fill(original.timezone);
    await page.getByLabel("Week starts on").selectOption(original.week_start);
    await page.getByLabel("Default time block length").selectOption(String(original.default_slot_minutes));
    await page.getByLabel("Work day starts").fill(original.work_start);
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText("Preferences saved.")).toBeVisible();
  }
});

test("invalid preferences show validation messages", async ({ page }) => {
  await openScreen(page, "/settings", "Settings");
  await page.getByLabel("Time zone").fill("Not/AZone");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText(/valid IANA time zone/)).toBeVisible();
});
