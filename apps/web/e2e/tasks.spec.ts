import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localDayAt, openScreen, taskMenu, tokenBackground, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const card = (page: Page, title: string) => page.locator('[data-testid="task-card"]', { hasText: title });

const col = (page: Page, name: string) => page.getByTestId(`col-${name}`);
const inCol = (page: Page, name: string, title: string) => col(page, name).locator('[data-testid="task-card"]', { hasText: title });
const status = (page: Page, title: string) => card(page, title).locator("span[data-status]").first();

/** Create a task in the dialog; `today` gives it today's date so it sits in To do (else it has no date). */
async function createViaUi(page: Page, title: string, today = false) {
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  if (today) await dialog.getByRole("button", { name: "Today", exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, title)).toBeVisible();
}

test("create a task, reload, it is still there (persistence)", async ({ page }) => {
  const title = `Persist ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  await expect(status(page, title)).toHaveText("Pending");
  await expect(page.getByTestId("strip-undated").locator('[data-testid="task-card"]', { hasText: title })).toBeVisible();
  await page.reload();
  await expect(card(page, title)).toBeVisible();
});

test("create with priority, category, deadline, estimate and recurrence; edit keeps them", async ({ page, request }) => {
  const title = `Full ${uid()}`;
  const category = `Study ${uid()}`;
  await apiPost(request, "/categories", { name: category });
  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Today", exact: true }).click();
  await dialog.getByTestId("task-category").getByRole("radio", { name: category, exact: true }).click();
  await dialog.getByText("More options").click();
  await dialog.getByLabel("Priority").selectOption("urgent");

  await dialog.getByLabel("Estimated minutes").fill("90");
  await dialog.getByLabel("Repeat").selectOption("weekly");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const c = card(page, title);
  await expect(c).toContainText("Urgent");
  await expect(c.getByTestId("category-badge")).toHaveText(category);
  await expect(c).toContainText("90 min");
  await expect(c).toContainText("Repeats");

  await expect(inCol(page, "todo", title)).toBeVisible();
  await taskMenu(page, c, "Edit");
  await expect(dialog.getByLabel("Estimated minutes")).toHaveValue("90");
  await expect(dialog.getByLabel("Repeat")).toHaveValue("weekly");
  await dialog.getByLabel("Estimated minutes").fill("45");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(c).toContainText("45 min");
});

test("form validation shows errors and rejects COUNT in a custom rule", async ({ page }) => {
  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter a title.")).toBeVisible();
  await dialog.getByLabel("Title").fill(`Rule ${uid()}`);
  await dialog.getByText("More options").click();
  await dialog.getByRole("button", { name: "Pick date" }).click();
  await dialog.getByLabel("Deadline").fill("2031-05-01T10:00");
  await dialog.getByLabel("Repeat").selectOption("custom");
  await dialog.getByLabel("Recurrence rule").fill("FREQ=DAILY;COUNT=3");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText(/COUNT is not supported/)).toBeVisible();
  await dialog.getByLabel("Recurrence rule").fill("FREQ=WEEKLY;BYDAY=MO");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
});

test("start, complete, reopen, cancel and restore move the card and show its status", async ({ page }) => {
  const title = `Flow ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title, true);
  const c = card(page, title);
  await expect(inCol(page, "todo", title)).toBeVisible();

  await c.getByRole("button", { name: "Start" }).click();
  await expect(inCol(page, "in_progress", title)).toBeVisible();
  await expect(status(page, title)).toHaveText("In progress");

  await c.getByRole("button", { name: "Complete" }).click();
  await expect(inCol(page, "done", title)).toBeVisible();
  await expect(status(page, title)).toHaveText("Completed");
  await expect(c).toHaveAttribute("data-status", "completed");
  // A done card has no main buttons; only "Reopen" is offered in its menu.
  await expect(c.getByRole("button", { name: "Start" })).toHaveCount(0);
  await c.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Start" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Reopen" }).click();
  await expect(inCol(page, "todo", title)).toBeVisible();
  await expect(status(page, title)).toHaveText("Pending");

  // Canceled tasks fold away under Done ("1 canceled or missed on this day") with a real status badge.
  await taskMenu(page, c, "Cancel task");
  await expect(inCol(page, "todo", title)).toHaveCount(0);
  await col(page, "done").getByRole("button", { name: /canceled or missed on this day/ }).click();
  const badge = status(page, title);
  await expect(badge).toHaveText("Canceled");
  await expect(badge).toHaveClass(/text-status-canceled/);
  expect(await badge.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenBackground(page, "bg-status-canceled-soft"));
  await expect(badge.locator("svg")).toBeVisible();
  await taskMenu(page, c, "Restore");
  await expect(inCol(page, "todo", title)).toBeVisible();

  // History records the changes (Details opens in a pop-up).
  await taskMenu(page, c, "Details");
  const details = page.getByRole("dialog");
  await expect(details.getByRole("list", { name: "History" })).toContainText("status");
  await details.getByRole("button", { name: "Close" }).last().click();
  await expect(details).toBeHidden();
});

test("all five statuses come from the API and each has its place on today's board", async ({ page, request }) => {
  const tag = uid();
  await apiPost(request, "/tasks", { title: `S-pending ${tag}` });
  const inProgress = await apiPost<{ id: string }>(request, "/tasks", { title: `S-progress ${tag}` });
  const done = await apiPost<{ id: string }>(request, "/tasks", { title: `S-done ${tag}` });
  const canceled = await apiPost<{ id: string }>(request, "/tasks", { title: `S-canceled ${tag}` });
  await apiPost(request, `/tasks/${inProgress.id}/transition`, { to: "in_progress" });
  await apiPost(request, `/tasks/${done.id}/transition`, { to: "completed" });
  await apiPost(request, `/tasks/${canceled.id}/transition`, { to: "canceled" });
  await apiPost(request, "/tasks", { title: `S-missed ${tag}`, deadline_at: new Date(Date.now() - 60_000).toISOString() }); // missed: waits in Overdue

  await openScreen(page, "/tasks", "Tasks");
  await expect(page.getByTestId("strip-undated").locator('[data-testid="task-card"]', { hasText: `S-pending ${tag}` })).toBeVisible();
  await expect(inCol(page, "in_progress", `S-progress ${tag}`)).toBeVisible();
  await expect(inCol(page, "done", `S-done ${tag}`)).toBeVisible();
  await expect(page.getByTestId("strip-overdue").locator('[data-testid="task-card"]', { hasText: `S-missed ${tag}` })).toBeVisible();
  await col(page, "done").getByRole("button", { name: /canceled or missed on this day/ }).click();
  const expected: [string, string][] = [
    [`S-pending ${tag}`, "Pending"],
    [`S-progress ${tag}`, "In progress"],
    [`S-done ${tag}`, "Completed"],
    [`S-canceled ${tag}`, "Canceled"],
    [`S-missed ${tag}`, "Missed"],
  ];
  for (const [title, label] of expected) await expect(status(page, title)).toHaveText(label);
  // Missed and canceled show a visible badge with text and icon.
  for (const title of [`S-missed ${tag}`, `S-canceled ${tag}`]) await expect(status(page, title).locator("svg")).toBeVisible();
});

test("the board has To do, In progress and Done columns; buttons and dragging move cards", async ({ page, request }) => {
  const tag = uid();
  const { timezone } = await getPrefs(request);
  const today = localDayAt(timezone, 0, "23:59");
  await apiPost(request, "/tasks", { title: `F-open ${tag}`, deadline_at: today });
  const t2 = await apiPost<{ id: string }>(request, "/tasks", { title: `F-done ${tag}` });
  await apiPost(request, `/tasks/${t2.id}/transition`, { to: "completed" });
  await openScreen(page, "/tasks", "Tasks");
  for (const [name, heading] of [["todo", "To do"], ["in_progress", "In progress"], ["done", "Done"]] as const)
    await expect(col(page, name).getByRole("heading", { level: 2, name: new RegExp(heading) })).toBeVisible();
  await expect(card(page, `F-open ${tag}`)).toHaveCount(1);
  await expect(inCol(page, "todo", `F-open ${tag}`)).toBeVisible();
  await expect(inCol(page, "done", `F-done ${tag}`)).toBeVisible();

  // Completing from To do moves the card to Done.
  await inCol(page, "todo", `F-open ${tag}`).getByRole("button", { name: "Complete" }).click();
  await expect(inCol(page, "done", `F-open ${tag}`)).toBeVisible();

  // Dragging a card to another column changes its status.
  const dragTitle = `F-drag ${tag}`;
  await apiPost(request, "/tasks", { title: dragTitle, deadline_at: today });
  await page.reload();
  await col(page, "todo").getByTestId("board-item").filter({ hasText: dragTitle }).dragTo(col(page, "in_progress"));
  await expect(inCol(page, "in_progress", dragTitle)).toBeVisible();
  await expect(page.getByText(`${dragTitle} moved to In progress.`)).toBeVisible();
  await col(page, "in_progress").getByTestId("board-item").filter({ hasText: dragTitle }).getByRole("heading").dragTo(col(page, "done").getByRole("heading").first());
  await expect(inCol(page, "done", dragTitle)).toBeVisible();
  // Done -> In progress reopens and starts it.
  await page.reload();
  await col(page, "done").getByTestId("board-item").filter({ hasText: dragTitle }).getByRole("heading").dragTo(col(page, "in_progress").getByRole("heading").first());
  await expect(inCol(page, "in_progress", dragTitle)).toBeVisible();

  // Done is per day: yesterday's column does not show today's work.
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(inCol(page, "done", `F-done ${tag}`)).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(inCol(page, "done", `F-done ${tag}`)).toBeVisible();
});

test("Do today and Move to another day change the deadline day", async ({ page, request }) => {
  const tag = uid();
  const { timezone } = await getPrefs(request);
  await apiPost(request, "/tasks", { title: `NoDate ${tag}` });
  const later = await apiPost<{ id: string }>(request, "/tasks", { title: `Later ${tag}`, deadline_at: localDayAt(timezone, 0, "23:30") });
  await openScreen(page, "/tasks", "Tasks");
  // Do today: the undated task gets today's date (end of the day) and joins To do.
  await page.getByTestId("strip-undated").locator('[data-testid="task-card"]', { hasText: `NoDate ${tag}` }).getByRole("button", { name: "Do today" }).click();
  await expect(inCol(page, "todo", `NoDate ${tag}`)).toBeVisible();
  // Move to another day keeps the clock time.
  await taskMenu(page, card(page, `Later ${tag}`), "Move to another day");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("New day").fill(new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(localDayAt(timezone, 2, "12:00"))));
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, `Later ${tag}`)).toHaveCount(0);
  const moved = await apiGet<{ deadline_at: string }>(request, `/tasks/${later.id}`);
  expect(Date.parse(moved.deadline_at)).toBe(Date.parse(localDayAt(timezone, 2, "23:30")));
});

test("subtasks can be added and completed", async ({ page }) => {
  const title = `Parent ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  await taskMenu(page, card(page, title), "Details");
  const c = page.getByRole("dialog");
  await c.getByLabel("New subtask").fill("Sub one");
  await c.getByRole("button", { name: "Add" }).click();
  await expect(c.getByText("Sub one")).toBeVisible();
  await c.getByRole("region", { name: "Subtasks" }).getByRole("button", { name: "Complete" }).click();
  await expect(c.getByRole("region", { name: "Subtasks" }).locator("span[data-status]")).toHaveText("Completed");
});

test("delete asks for confirmation and removes the task", async ({ page }) => {
  const title = `Del ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  const c = card(page, title);
  await taskMenu(page, c, "Delete");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete this task?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(c).toBeVisible();

  await taskMenu(page, c, "Delete");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(card(page, title)).toHaveCount(0);
  await page.reload();
  await expect(card(page, title)).toHaveCount(0);
});

test("deleting a task with subtasks asks what to do with them", async ({ page, request }) => {
  const title = `Tree ${uid()}`;
  const parent = await apiPost<{ id: string }>(request, "/tasks", { title });
  await apiPost(request, `/tasks/${parent.id}/subtasks`, { title: `Child ${uid()}` });
  await openScreen(page, "/tasks", "Tasks");
  await taskMenu(page, card(page, title), "Delete");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog).toContainText("has subtasks");
  await dialog.getByRole("button", { name: "Delete with subtasks" }).click();
  await expect(card(page, title)).toHaveCount(0);
});

test("new task is simple: one field, deadline chips, add another", async ({ page, request }) => {
  const a = `Quick ${uid()}`;
  const b = `Second ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  // only the title and the deadline chips are visible; the rest is folded away
  await expect(dialog.getByLabel("Title")).toBeVisible();
  for (const chip of ["Today", "Tomorrow", "Next week", "Pick date"]) await expect(dialog.getByRole("button", { name: chip })).toBeVisible();
  await expect(dialog.getByLabel("Priority")).toBeHidden();
  await dialog.getByLabel("Title").fill(a);
  await dialog.getByRole("button", { name: "Tomorrow" }).click();
  await expect(dialog.getByRole("button", { name: "Tomorrow" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Add another" }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Title")).toHaveValue("");
  // Due tomorrow, so it is not on today's board.
  await expect(card(page, a)).toHaveCount(0);
  await dialog.getByLabel("Title").fill(b);
  await dialog.getByLabel("Title").press("Enter"); // Enter saves
  await expect(dialog).toBeHidden();
  await expect(card(page, b)).toBeVisible();
  const tasks = await apiGet<{ items: { title: string; deadline_at: string | null }[] }>(request, "/tasks?limit=500");
  expect(tasks.items.find((t) => t.title === a)?.deadline_at).not.toBeNull();
  expect(tasks.items.find((t) => t.title === b)?.deadline_at).toBeNull();
});
