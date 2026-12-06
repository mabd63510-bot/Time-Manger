import { expect, test } from "@playwright/test";
import { apiGet, apiPost, openScreen, screenshotPath, todayAtUtc, uid } from "./helpers";

// English-looking words that must not appear on the dashboard once the interface is Arabic or Hebrew.
const ENGLISH_DASHBOARD = ["This week", "Tasks completed", "Focused work", "Missed sessions", "Assignments due", "Today's agenda", "Quick add", "New task", "Open AI Inbox"];

for (const [label, code] of [
  ["العربية", "ar"],
  ["עברית", "he"],
] as const) {
  test(`dashboard is fully translated in ${code}`, async ({ page }, info) => {
    await openScreen(page, "/", "Dashboard");
    await page.getByRole("banner").getByRole("button", { name: label }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    const main = page.getByRole("main");
    await expect(main).toBeVisible();
    const text = await main.innerText();
    for (const english of ENGLISH_DASHBOARD) expect(text, `${english} is still English in ${code}`).not.toContain(english);
    await page.screenshot({ path: screenshotPath(info, `dashboard-${code}`) });
  });
}

test("clicking an empty calendar slot opens the new-event dialog at that time", async ({ page }, info) => {
  await openScreen(page, "/calendar", "Calendar");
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
  await openScreen(page, "/calendar", "Calendar");
  const h = await page.locator(".fc-timegrid-slot-lane").first().evaluate((el) => el.getBoundingClientRect().height);
  expect(h).toBeGreaterThanOrEqual(40);
});

test("an existing event can be edited, canceled with undo, and deleted", async ({ page, request }) => {
  const name = `Edit me ${uid()}`;
  const ev = await apiPost<{ id: string }>(request, "/events", {
    title: name,
    start_at: todayAtUtc(12).toISOString(),
    end_at: todayAtUtc(13).toISOString(),
    is_fixed: false,
  });
  await openScreen(page, "/calendar", "Calendar");
  await page.locator(".fc-event", { hasText: name }).first().click();
  const panel = page.getByTestId("selected-item");
  await expect(panel).toContainText(name);

  // edit the title
  await panel.getByRole("button", { name: "Edit event" }).click();
  const dialog = page.getByRole("dialog");
  const renamed = `${name} v2`;
  await dialog.getByLabel("Title").fill(renamed);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await apiGet<{ title: string }>(request, `/events/${ev.id}`)).title).toBe(renamed);

  // cancel keeps the event with a canceled status, undo restores it
  await page.locator(".fc-event", { hasText: renamed }).first().click();
  await page.getByTestId("selected-item").getByRole("button", { name: "Cancel event" }).click();
  await expect.poll(async () => (await apiGet<{ status: string }>(request, `/events/${ev.id}`)).status).toBe("canceled");
  await page.getByTestId("selected-item").getByRole("button", { name: "Undo cancel" }).click();
  await expect.poll(async () => (await apiGet<{ status: string }>(request, `/events/${ev.id}`)).status).toBe("scheduled");

  // delete asks first
  await page.getByTestId("selected-item").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".fc-event", { hasText: renamed })).toHaveCount(0);
});
