import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localInput, openScreen, todayAtUtc, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

interface Session {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
}
interface EventRow {
  id: string;
  start_at: string;
  end_at: string;
}

const item = (page: Page, kind: string, title: string) => page.locator(`.fc-event[data-kind="${kind}"]`, { hasText: title }).first();

async function newTask(request: Parameters<typeof apiPost>[0], title: string) {
  return apiPost<{ id: string }>(request, "/tasks", { title });
}

test("create a work session in the calendar: right status color, persists after reload", async ({ page, request }) => {
  const prefs = await getPrefs(request);
  const title = `Cal task ${uid()}`;
  await newTask(request, title);
  await openScreen(page, "/calendar", "Calendar");
  await page.getByRole("button", { name: "New work session" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Task").selectOption({ label: title });
  // A future slot after the fixed slots (06-18 UTC) other tests use: a session whose end has passed
  // is shown as missed, not planned.
  const futureStart = new Date(Math.max(Date.now() + 2 * 3600_000, todayAtUtc(19).getTime()));
  futureStart.setUTCMinutes(0, 0, 0);
  await dialog.getByLabel("Start").fill(localInput(futureStart, prefs.timezone));
  await dialog.getByLabel("End").fill(localInput(new Date(futureStart.getTime() + 3600_000), prefs.timezone));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const ev = item(page, "work_session", title);
  await expect(ev).toBeVisible();
  // blocks take their category's tint (none here: the dashed grey); the status is a class and a word
  await expect(ev).toHaveClass(/tm-st-pending/);
  await expect(ev).toHaveClass(/tm-cat-none/);
  await expect(ev).toHaveAttribute("aria-label", /Planned/);

  await page.reload();
  await expect(item(page, "work_session", title)).toBeVisible();
});

test("session status colors follow the API status", async ({ page, request }) => {
  const title = `Status task ${uid()}`;
  const task = await newTask(request, title);
  const s = await apiPost<Session>(request, "/work-sessions", { task_id: task.id, start_at: todayAtUtc(8).toISOString(), end_at: todayAtUtc(9).toISOString() });
  await openScreen(page, "/calendar", "Calendar");
  const ev = item(page, "work_session", title);
  await ev.click();
  await page.getByTestId("selected-item").getByRole("button", { name: "Complete" }).click();
  await expect(ev).toHaveClass(/tm-st-completed/);
  // done items fade and are struck through
  await expect.poll(() => ev.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeLessThan(1);
  expect((await apiGet<Session>(request, `/work-sessions/${s.id}`)).status).toBe("completed");
});

test("a fixed event shows as an event and is never draggable", async ({ page, request }) => {
  const title = `Fixed ${uid()}`;
  await apiPost(request, "/events", { title, start_at: todayAtUtc(11).toISOString(), end_at: todayAtUtc(12).toISOString(), is_fixed: true });
  await openScreen(page, "/calendar", "Calendar");
  const ev = item(page, "event", title);
  await expect(ev).toBeVisible();
  await expect(ev).toHaveClass(/tm-kind-event/);
  await expect(ev).not.toHaveClass(/fc-event-draggable/);
  // The accessible name carries the status label even for short items.
  await expect(ev).toHaveAttribute("aria-label", new RegExp(`${title}, Event, No category, \\d`));
});

test("overlap with a fixed event shows the conflict; Schedule anyway saves, the fixed event is unchanged", async ({ page, request }) => {
  const prefs = await getPrefs(request);
  const fixedTitle = `Lecture ${uid()}`;
  const fixedStart = todayAtUtc(13);
  const fixedEnd = todayAtUtc(14);
  const fixed = await apiPost<EventRow>(request, "/events", { title: fixedTitle, start_at: fixedStart.toISOString(), end_at: fixedEnd.toISOString(), is_fixed: true });
  const taskTitle = `Clash ${uid()}`;
  await newTask(request, taskTitle);

  await openScreen(page, "/calendar", "Calendar");
  await page.getByRole("button", { name: "New work session" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Task").selectOption({ label: taskTitle });
  await dialog.getByLabel("Start").fill(localInput(todayAtUtc(13, 30), prefs.timezone));
  await dialog.getByLabel("End").fill(localInput(todayAtUtc(14, 30), prefs.timezone));
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog.getByTestId("conflict-item")).toContainText(fixedTitle);
  await expect(dialog.getByTestId("conflict-item")).toContainText("Fixed");
  await expect(item(page, "work_session", taskTitle)).toHaveCount(0);

  await dialog.getByRole("button", { name: "Schedule anyway" }).click();
  await expect(dialog).toBeHidden();
  await expect(item(page, "work_session", taskTitle)).toBeVisible();

  const after = await apiGet<EventRow>(request, `/events/${fixed.id}`);
  expect(new Date(after.start_at).toISOString()).toBe(fixedStart.toISOString());
  expect(new Date(after.end_at).toISOString()).toBe(fixedEnd.toISOString());
});

test("dragging a work session persists the new time", async ({ page, request }) => {
  const taskTitle = `Drag ${uid()}`;
  const task = await newTask(request, taskTitle);
  const start = todayAtUtc(9);
  const s = await apiPost<Session>(request, "/work-sessions", { task_id: task.id, start_at: start.toISOString(), end_at: todayAtUtc(10).toISOString() });
  await openScreen(page, "/calendar", "Calendar");
  const ev = item(page, "work_session", taskTitle);
  await expect(ev).toBeVisible();
  await expect(ev).toHaveClass(/fc-event-draggable/);
  const box = (await ev.boundingBox())!;
  const slotHeight = (await page.locator(".fc-timegrid-slot-lane").first().boundingBox())!.height;
  await page.mouse.move(box.x + box.width / 2, box.y + 6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 6 + slotHeight * 2, { steps: 12 });
  await page.mouse.up();
  // Other tests leave sessions around; if the new slot overlaps one, confirm the conflict.
  await page.getByRole("button", { name: "Schedule anyway" }).click({ timeout: 3000 }).catch(() => undefined);
  await expect.poll(async () => Date.parse((await apiGet<Session>(request, `/work-sessions/${s.id}`)).start_at), { timeout: 10_000 }).toBeGreaterThan(start.getTime());
});

test("month view: click a day, make a weekly event on Monday and Tuesday at 20:30 until the end of the month", async ({ page, request }) => {
  const title = `Gym ${uid()}`;
  await openScreen(page, "/calendar", "Calendar");
  await expect(page.getByLabel("Move an item")).toHaveCount(0); // the move toolbar was removed
  await page.getByRole("button", { name: "Month", exact: true }).click();
  await page.locator(".fc-daygrid-day:not(.fc-day-other)").nth(3).locator(".fc-daygrid-day-frame").click({ position: { x: 20, y: 60 } });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(title);
  const start = await dialog.getByLabel("Start").inputValue();
  expect(start).toMatch(/T\d{2}:\d{2}$/); // a timed event, not all day
  const day = start.slice(0, 10);
  await dialog.getByLabel("Start").fill(`${day}T20:30`);
  await dialog.getByLabel("End").fill(`${day}T22:00`);
  await dialog.getByLabel("Repeats").selectOption("weekly");
  const days = dialog.getByTestId("repeat-days");
  for (const b of await days.getByRole("button", { pressed: true }).all()) await b.click();
  await days.getByRole("button", { name: "Mon" }).click();
  await days.getByRole("button", { name: "Tue" }).click();
  const [y, m] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y ?? 2026, m ?? 1, 0)).toISOString().slice(0, 10);
  await dialog.getByLabel("Until").fill(last);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const events = await apiGet<{ items: { title: string; recurrence_rule: string | null }[] }>(request, "/events?limit=500");
  const saved = events.items.find((e) => e.title === title);
  expect(saved?.recurrence_rule).toMatch(/^FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=\d{8}T\d{6}Z$/);
});
