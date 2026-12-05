import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localInput, openScreen, selectByText, todayAtUtc, tokenBackground, uid } from "./helpers";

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
  await expect(ev).toHaveClass(/tm-ev-pending/);
  await expect(ev).toContainText("Planned");
  expect(await ev.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenBackground(page, "bg-status-pending-soft"));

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
  await expect(ev).toHaveClass(/tm-ev-completed/);
  expect(await ev.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenBackground(page, "bg-status-completed-soft"));
  expect((await apiGet<Session>(request, `/work-sessions/${s.id}`)).status).toBe("completed");
});

test("a fixed event shows as an event and is never draggable", async ({ page, request }) => {
  const title = `Fixed ${uid()}`;
  await apiPost(request, "/events", { title, start_at: todayAtUtc(11).toISOString(), end_at: todayAtUtc(12).toISOString(), is_fixed: true });
  await openScreen(page, "/calendar", "Calendar");
  const ev = item(page, "event", title);
  await expect(ev).toBeVisible();
  await expect(ev).toHaveClass(/tm-ev-event/);
  await expect(ev).not.toHaveClass(/fc-event-draggable/);
  // The accessible name carries the status label even for short items.
  await expect(ev).toHaveAttribute("aria-label", new RegExp(`${title}, Event, Event`));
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

test("keyboard move persists through the API; a conflict offers revert and the fixed event stays", async ({ page, request }) => {
  const taskTitle = `Kbd ${uid()}`;
  const task = await newTask(request, taskTitle);
  const start = todayAtUtc(15);
  const s = await apiPost<Session>(request, "/work-sessions", { task_id: task.id, start_at: start.toISOString(), end_at: todayAtUtc(16).toISOString() });
  const fixedTitle = `Wall ${uid()}`;
  const fixed = await apiPost<EventRow>(request, "/events", { title: fixedTitle, start_at: todayAtUtc(17).toISOString(), end_at: todayAtUtc(18).toISOString(), is_fixed: true });
  const startMs = async () => Date.parse((await apiGet<Session>(request, `/work-sessions/${s.id}`)).start_at);

  await openScreen(page, "/calendar", "Calendar");
  await selectByText(page.getByLabel("Move an item"), taskTitle);
  const later = page.getByRole("button", { name: "30 min later" });
  await later.click();
  await expect.poll(startMs).toBe(start.getTime() + 30 * 60000);
  await later.click(); // 16:00-17:00 ends exactly where the fixed event starts: no overlap
  await expect.poll(startMs).toBe(start.getTime() + 60 * 60000);

  await later.click(); // 16:30-17:30 overlaps the fixed event -> conflict dialog, same flow as drag and drop
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Schedule conflict");
  await expect(dialog).toContainText(fixedTitle);
  await dialog.getByRole("button", { name: "Revert" }).click();
  await expect(dialog).toBeHidden();
  expect(await startMs()).toBe(start.getTime() + 60 * 60000);

  await later.click();
  await dialog.getByRole("button", { name: "Schedule anyway" }).click();
  await expect.poll(startMs).toBe(start.getTime() + 90 * 60000);
  const fixedAfter = await apiGet<EventRow>(request, `/events/${fixed.id}`);
  expect(Date.parse(fixedAfter.start_at)).toBe(todayAtUtc(17).getTime());
  expect(Date.parse(fixedAfter.end_at)).toBe(todayAtUtc(18).getTime());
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

test("create a flexible event; the keyboard buttons move it and it is saved", async ({ page, request }) => {
  const title = `Flex ${uid()}`;
  const startOf = async () => {
    const cal = await apiGet<{ items: { title: string; start_at: string }[] }>(
      request,
      `/calendar?start=${encodeURIComponent(new Date(Date.now() - 86400000).toISOString())}&end=${encodeURIComponent(new Date(Date.now() + 8 * 86400000).toISOString())}`,
    );
    return Date.parse(cal.items.find((i) => i.title === title)?.start_at ?? "");
  };
  await openScreen(page, "/calendar", "Calendar");
  await page.getByRole("button", { name: "New event" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel(/Fixed/).uncheck();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(item(page, "event", title)).toBeVisible();
  const before = await startOf();
  await selectByText(page.getByLabel("Move an item"), title);
  await page.getByRole("button", { name: "30 min later" }).click();
  await expect.poll(startOf).toBe(before + 30 * 60000);
});

test("find free time lists slots; an impossible request shows the report", async ({ page }) => {
  await openScreen(page, "/calendar", "Calendar");
  await page.getByLabel("Duration (minutes)").fill("30");
  await page.getByRole("button", { name: "Find free time" }).last().click();
  await expect(page.getByTestId("free-slot").first()).toBeVisible();

  await page.getByLabel("Duration (minutes)").fill("1440");
  await page.getByRole("button", { name: "Find free time" }).last().click();
  const report = page.getByTestId("impossible-report");
  await expect(report).toBeVisible();
  await expect(report).toContainText("Longest free block");
  await expect(report).toContainText("Short by");
});

test("a free slot can be turned into a work session", async ({ page, request }) => {
  const title = `Slot task ${uid()}`;
  await newTask(request, title);
  await openScreen(page, "/calendar", "Calendar");
  await page.getByLabel("Duration (minutes)").fill("30");
  await page.getByRole("button", { name: "Find free time" }).last().click();
  await page.getByRole("button", { name: "Plan a session here" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Task").selectOption({ label: title });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
});
