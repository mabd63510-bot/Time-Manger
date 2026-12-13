import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localDayAt, localInput, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

interface TaskRow {
  id: string;
  title: string;
  deadline_at: string | null;
  event_id: string | null;
}

const card = (page: Page, title: string) => page.locator('[data-testid="task-card"]', { hasText: title });

async function makeEvent(request: Parameters<typeof apiPost>[0], title: string, tz: string, hm = "22:00", endHm = "22:45") {
  return apiPost<{ id: string; start_at: string; end_at: string }>(request, "/events", {
    title,
    start_at: localDayAt(tz, 0, hm),
    end_at: localDayAt(tz, 0, endHm),
    timezone: tz,
    is_fixed: false,
  });
}

test("link a new task to an event, see the chip, then tick it in the event's Get ready list", async ({ page, request }) => {
  const prefs = await getPrefs(request);
  const id = uid();
  const eventTitle = `Meeting ${id}`;
  const taskTitle = `Slides ${id}`;
  const ev = await makeEvent(request, eventTitle, prefs.timezone);

  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  await dialog.getByLabel("Title").fill(taskTitle);
  await dialog.getByRole("button", { name: "Link to event" }).click();
  const picker = page.getByTestId("event-picker");
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: new RegExp(eventTitle) }).click();
  await expect(picker).toBeHidden();
  const link = dialog.getByTestId("task-event-link");
  await expect(link).toContainText(eventTitle);
  await expect(link.getByRole("checkbox", { name: "Due" })).toBeChecked();
  await expect(link.getByRole("combobox", { name: "Due" })).toHaveValue("end");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const saved = (await apiGet<{ items: TaskRow[] }>(request, `/tasks?event_id=${ev.id}`)).items;
  expect(saved.map((x) => x.title)).toEqual([taskTitle]);
  expect(Date.parse(saved[0]!.deadline_at!)).toBe(Date.parse(ev.end_at)); // due when the event ends (a linked task is done during it)

  const chip = card(page, taskTitle).getByTestId("event-chip");
  await expect(chip).toContainText(eventTitle);
  await chip.click();
  await expect(page).toHaveURL(/\/calendar/);
  const ready = page.getByTestId("get-ready");
  await expect(ready).toContainText(taskTitle);
  await expect(ready).toContainText("0 of 1 done");
  await ready.getByRole("checkbox", { name: `Done: ${taskTitle}` }).click(); // ticks once the server has it
  await expect(ready).toContainText("1 of 1 done");
  await ready.getByRole("textbox", { name: "Add task for this event" }).fill(`Room ${id}`);
  await ready.getByRole("button", { name: "Add" }).click();
  await expect(ready).toContainText(`Room ${id}`);
  await expect(ready).toContainText("1 of 2 done");
  await page.keyboard.press("Escape");
  const block = page.locator('.fc-event[data-kind="event"]', { hasText: eventTitle }).first();
  await expect(block.getByTestId("linked-badge")).toHaveText("1/2");
  // Clean up: these tasks carry a due "before the event" reminder whose banner would cover other tests' clicks.
  for (const x of (await apiGet<{ items: TaskRow[] }>(request, `/tasks?event_id=${ev.id}`)).items) {
    expect((await request.delete(`/api/v1/tasks/${x.id}?confirm=true`, { headers: { "X-Time-Manger-Client": "web" } })).ok()).toBeTruthy();
  }
});

test("moving a linked event asks first and moves the deadline along", async ({ page, request }) => {
  const prefs = await getPrefs(request);
  const id = uid();
  const eventTitle = `Review ${id}`;
  const ev = await makeEvent(request, eventTitle, prefs.timezone, "23:00", "23:30");
  const task = await apiPost<TaskRow>(request, "/tasks", {
    title: `Notes ${id}`,
    event_id: ev.id,
    deadline_at: new Date(Date.parse(ev.start_at) - 3600_000).toISOString(),
  });

  await openScreen(page, "/calendar", "Calendar");
  await page.locator('.fc-event[data-kind="event"]', { hasText: eventTitle }).first().click();
  const dialog = page.getByRole("dialog", { name: "Edit event" });
  await expect(dialog.getByTestId("get-ready")).toContainText(`Notes ${id}`);
  const later = new Date(Date.parse(ev.start_at) + 30 * 60_000);
  await dialog.getByLabel("Start", { exact: true }).fill(localInput(later, prefs.timezone));
  await dialog.getByLabel("End", { exact: true }).fill(localInput(new Date(later.getTime() + 30 * 60_000), prefs.timezone));
  await dialog.getByRole("button", { name: "Save" }).click();
  const prompt = page.getByTestId("linked-prompt");
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "Move the deadlines too (recommended)" }).click();
  await expect(dialog).toBeHidden();
  const after = await apiGet<TaskRow>(request, `/tasks/${task.id}`);
  expect(Date.parse(after.deadline_at!)).toBe(Date.parse(task.deadline_at!) + 30 * 60_000);
});
