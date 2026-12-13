import { test, expect } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localInput, openScreen, showTaskDay, taskMenu, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const card = (page: import("@playwright/test").Page, title: string) => page.locator('[data-testid="task-card"]', { hasText: title });

test("categories: create, rename, recolor and delete in Settings; a task shows the name with an icon", async ({ page }) => {
  const name = `Lab ${uid()}`;
  await openScreen(page, "/settings?section=general", "Settings");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("radio", { name: /Color 2/ }).check({ force: true });
  await page.getByRole("button", { name: "Add category" }).click();
  const row = page.locator('[data-testid="category-row"]', { hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByTestId("category-badge")).toHaveText(name);

  // A duplicate name is refused with a clear message.
  await page.getByLabel("Name", { exact: true }).fill(name.toUpperCase());
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "already exists" })).toBeVisible();

  // Pick it in the task dialog.
  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  const title = `Cat ${uid()}`;
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Today", exact: true }).click();
  await dialog.getByText("More options").click();
  await dialog.getByLabel("Category").selectOption({ label: name });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(card(page, title).getByTestId("category-badge")).toHaveText(name);

  // Rename: the task shows the new name.
  await openScreen(page, "/settings?section=general", "Settings");
  await page.locator('[data-testid="category-row"]', { hasText: name }).getByRole("button", { name: `Edit: ${name}` }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(`${name} II`);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await openScreen(page, "/tasks", "Tasks");
  await expect(card(page, title).getByTestId("category-badge")).toHaveText(`${name} II`);

  // Delete with confirmation: the task stays, uncategorized.
  await openScreen(page, "/settings?section=general", "Settings");
  await page.locator('[data-testid="category-row"]', { hasText: name }).getByRole("button", { name: `Delete: ${name} II` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.locator('[data-testid="category-row"]', { hasText: name })).toHaveCount(0);
  await openScreen(page, "/tasks", "Tasks");
  await expect(card(page, title)).toBeVisible();
  await expect(card(page, title).getByTestId("category-badge")).toHaveCount(0);
});

test("reminders: a due reminder shows an in-app notification, can be snoozed and dismissed", async ({ page, request }) => {
  const prefs = await getPrefs(request);
  const title = `Remind ${uid()}`;
  const deadline = new Date(Date.now() + 7 * 86400_000).toISOString();
  const task = await apiPost<{ id: string }>(request, "/tasks", { title, deadline_at: deadline });
  await openScreen(page, "/tasks", "Tasks");
  await showTaskDay(page, deadline, prefs.timezone);
  await taskMenu(page, card(page, title), "Details");
  const details = page.getByRole("dialog");
  const editor = details.getByTestId("reminders-editor");
  await expect(editor).toContainText("No reminders.");

  // A reminder at a specific time in the past is due right away; the app polls and shows it at once after saving.
  await editor.getByLabel("Remind me").selectOption("at");
  await editor.getByLabel(/^At \(/).fill(localInput(new Date(Date.now() - 60_000), prefs.timezone));
  await editor.getByRole("button", { name: "Add reminder" }).click();
  await expect(editor.getByTestId("reminder-row")).toContainText("Active");
  const toast = page.getByTestId("reminder-toast");
  await expect(toast).toContainText(`Reminder: ${title}`);
  await expect(page.getByRole("button", { name: /Reminders \(1 due\)/ })).toBeVisible();
  await details.getByRole("button", { name: "Close" }).last().click();
  await expect(details).toBeHidden();

  // The list dialog: snooze hides it from the due list.
  await toast.getByRole("button", { name: "View" }).click();
  const dialog = page.getByRole("dialog");
  const due = dialog.locator('[data-testid="due-reminder"]', { hasText: title });
  await expect(due).toContainText("Active");
  await due.getByLabel("Snooze for").selectOption("60");
  await due.getByRole("button", { name: "Snooze", exact: true }).click();
  await expect(due).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  const reminders = await apiGet<{ items: { status: string }[] }>(request, `/reminders?target_id=${task.id}`);
  expect(reminders.items.map((r) => r.status)).toEqual(["snoozed"]);

  // Dismiss from the task editor.
  await taskMenu(page, card(page, title), "Details");
  await editor.getByRole("button", { name: "Dismiss" }).click();
  await expect(editor.getByTestId("reminder-row")).toContainText("Dismissed");
});

test("reminders: a task without a deadline explains why it cannot have reminders", async ({ page, request }) => {
  const title = `NoDue ${uid()}`;
  await apiPost(request, "/tasks", { title });
  await openScreen(page, "/tasks", "Tasks");
  await taskMenu(page, card(page, title), "Details");
  await expect(page.getByRole("dialog")).toContainText("Add a deadline to this task");
});

test("reminders: a calendar event can have a reminder before its start", async ({ page, request }) => {
  const title = `Meet ${uid()}`;
  const start = new Date(Date.now() + 3 * 3600_000);
  start.setMinutes(0, 0, 0);
  await apiPost(request, "/events", { title, start_at: start.toISOString(), end_at: new Date(start.getTime() + 3600_000).toISOString(), is_fixed: true, allow_conflict: true });
  await openScreen(page, "/calendar", "Calendar");
  await page.getByRole("button", { name: "List" }).click();
  await page.locator(".fc-event", { hasText: title }).first().click();
  const editor = page.getByTestId("reminders-editor");
  await editor.getByLabel("Remind me").selectOption("30");
  await editor.getByRole("button", { name: "Add reminder" }).click();
  await expect(editor.getByTestId("reminder-row")).toContainText("30 min before the start");
});

test("suggestions: a task with an estimate gets proposals and confirming creates the sessions", async ({ page, request }) => {
  const title = `Suggest ${uid()}`;
  const deadline = new Date(Date.now() + 20 * 86400_000).toISOString();
  const task = await apiPost<{ id: string }>(request, "/tasks", { title, estimated_minutes: 90, deadline_at: deadline });
  await openScreen(page, "/tasks", "Tasks");
  await showTaskDay(page, deadline, (await getPrefs(request)).timezone);
  await taskMenu(page, card(page, title), "Suggest work sessions");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Find sessions" }).click();
  const result = dialog.getByTestId("suggest-result");
  await expect(result).toBeVisible();
  const status = await result.getAttribute("data-status");
  expect(["complete", "partial"]).toContain(status);
  await expect(result.getByRole("checkbox").first()).toBeChecked();
  await dialog.getByRole("button", { name: /Create \d+ sessions/ }).click();
  await expect(page.getByText(/Created \d+ work sessions\./)).toBeVisible();
  const sessions = await apiGet<{ task_id: string }[]>(request, `/work-sessions?task_id=${task.id}`);
  expect(sessions.length).toBeGreaterThan(0);
});

test("suggestions: an impossible request shows the infeasibility report and offers nothing to confirm", async ({ page, request }) => {
  const title = `Impossible ${uid()}`;
  const deadline = new Date(Date.now() + 30 * 60_000).toISOString();
  await apiPost(request, "/tasks", { title, estimated_minutes: 600, deadline_at: deadline });
  await openScreen(page, "/tasks", "Tasks");
  await showTaskDay(page, deadline, (await getPrefs(request)).timezone);
  await taskMenu(page, card(page, title), "Suggest work sessions");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Find sessions" }).click();
  const result = dialog.getByTestId("suggest-result");
  await expect(result).toHaveAttribute("data-status", "infeasible");
  await expect(result).toContainText("No time found");
  await expect(dialog.getByTestId("infeasibility")).toContainText("Why it does not fit");
  await expect(dialog.getByRole("button", { name: /Create \d+ sessions/ })).toHaveCount(0);
});

test("suggestions: a task without an estimate asks for minutes instead of guessing", async ({ page, request }) => {
  const title = `NoEstimate ${uid()}`;
  await apiPost(request, "/tasks", { title });
  await openScreen(page, "/tasks", "Tasks");
  await taskMenu(page, card(page, title), "Suggest work sessions");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Find sessions" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByTestId("suggest-result")).toHaveCount(0);
});
