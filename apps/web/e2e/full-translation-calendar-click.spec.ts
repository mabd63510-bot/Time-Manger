import { expect, test, type Page } from "@playwright/test";
import { apiGet, apiPost, openScreen, screenshotPath, todayAtUtc, uid } from "./helpers";

// English-looking words that must not appear on the dashboard once the interface is Arabic or Hebrew.
const ENGLISH_DASHBOARD = ["This week", "Tasks completed", "Focused work", "Missed sessions", "Assignments due", "Today's agenda", "Quick add", "New task", "Open AI Inbox", "Quick note", "Save note", "Search notes"];

for (const [label, code] of [
  ["العربية", "ar"],
  ["עברית", "he"],
] as const) {
  test(`dashboard is fully translated in ${code}`, async ({ page }, info) => {
    await openScreen(page, "/", "Home");
    await page.getByRole("banner").getByRole("button", { name: label }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    const main = page.getByRole("main");
    await expect(main).toBeVisible();
    const text = await main.innerText();
    for (const english of ENGLISH_DASHBOARD) expect(text, `${english} is still English in ${code}`).not.toContain(english);
    await page.screenshot({ path: screenshotPath(info, `dashboard-${code}`) });
  });
}

/** Phones open the calendar as a list (2533fde); the time-grid tests need the Day or Week grid. */
async function openTimeGrid(page: Page) {
  await openScreen(page, "/calendar", "Calendar");
  if ((await page.locator(".fc-timegrid-slot-lane").count()) === 0) {
    await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Day" }).click();
  }
}

test("clicking an empty calendar slot opens the new-event dialog at that time", async ({ page }, info) => {
  await openTimeGrid(page);
  const slot = page.locator(".fc-timegrid-slot-lane").nth(4);
  await slot.scrollIntoViewIfNeeded();
  await slot.click({ position: { x: 20, y: 5 } });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Start")).not.toHaveValue("");
  const start = await dialog.getByLabel("Start").inputValue();
  const end = await dialog.getByLabel("End").inputValue();
  expect(new Date(end).getTime() - new Date(start).getTime()).toBe(3600_000);
  await page.screenshot({ path: screenshotPath(info, "calendar-click-dialog") });
});

test("calendar time slots are taller than the FullCalendar default", async ({ page }) => {
  await openTimeGrid(page);
  const h = await page.locator(".fc-timegrid-slot-lane").first().evaluate((el) => el.getBoundingClientRect().height);
  expect(h).toBeGreaterThanOrEqual(40);
});

test("clicking an event opens a pop-up to edit it, cancel it with undo, or delete it", async ({ page, request }) => {
  const name = `Edit me ${uid()}`;
  const ev = await apiPost<{ id: string }>(request, "/events", {
    title: name,
    start_at: todayAtUtc(12).toISOString(),
    end_at: todayAtUtc(13).toISOString(),
    is_fixed: false,
  });
  await openScreen(page, "/calendar", "Calendar");
  const open = async (title: string) => {
    await page.locator(".fc-event", { hasText: title }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Title")).toHaveValue(title);
    return dialog;
  };

  // edit the title in the pop-up
  let dialog = await open(name);
  const renamed = `${name} v2`;
  await dialog.getByLabel("Title").fill(renamed);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await apiGet<{ title: string }>(request, `/events/${ev.id}`)).title).toBe(renamed);

  // cancel keeps the event with a canceled status, undo restores it
  dialog = await open(renamed);
  await dialog.getByRole("button", { name: "Cancel event" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await apiGet<{ status: string }>(request, `/events/${ev.id}`)).status).toBe("canceled");
  dialog = await open(renamed);
  await expect(dialog).toContainText("This event is canceled");
  await dialog.getByRole("button", { name: "Undo cancel" }).click();
  await expect.poll(async () => (await apiGet<{ status: string }>(request, `/events/${ev.id}`)).status).toBe("scheduled");

  // delete asks first
  dialog = await open(renamed);
  await dialog.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".fc-event", { hasText: renamed })).toHaveCount(0);
});
