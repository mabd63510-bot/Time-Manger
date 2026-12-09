import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, openScreen, tokenBackground, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const card = (page: Page, title: string) => page.locator('[data-testid="task-card"]', { hasText: title });

async function createViaUi(page: Page, title: string) {
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, title)).toBeVisible();
}

test("create a task, reload, it is still there (persistence)", async ({ page }) => {
  const title = `Persist ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  await expect(card(page, title).locator("span[data-status]")).toHaveText("Pending");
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
  await dialog.getByText("More options").click();
  await dialog.getByRole("button", { name: "Pick date" }).click();
  await dialog.getByLabel("Priority").selectOption("urgent");
  await dialog.getByLabel("Category").selectOption({ label: category });
  await dialog.getByLabel("Deadline").fill("2031-05-01T10:00");
  await dialog.getByLabel("Estimated minutes").fill("90");
  await dialog.getByLabel("Repeat").selectOption("weekly");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const c = card(page, title);
  await expect(c).toContainText("Urgent");
  await expect(c.getByTestId("category-badge")).toHaveText(category);
  await expect(c).toContainText("90 min");
  await expect(c).toContainText("Repeats");

  await c.getByRole("button", { name: "Edit" }).click();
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

test("complete and cancel show the real status badge text and status token class", async ({ page }) => {
  const title = `Flow ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  const c = card(page, title);
  const badge = c.locator("span[data-status]");

  await c.getByRole("button", { name: "Start" }).click();
  await expect(badge).toHaveText("In progress");

  await c.getByRole("button", { name: "Complete" }).click();
  await expect(badge).toHaveText("Completed");
  await expect(badge).toHaveAttribute("data-status", "completed");
  await expect(badge).toHaveClass(/text-status-completed/);
  expect(await badge.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenBackground(page, "bg-status-completed-soft"));
  // Only "Reopen" is offered for a completed task.
  await expect(c.getByRole("button", { name: "Reopen" })).toBeVisible();
  await expect(c.getByRole("button", { name: "Start" })).toHaveCount(0);

  await c.getByRole("button", { name: "Reopen" }).click();
  await expect(badge).toHaveText("Pending");

  await c.getByRole("button", { name: "Cancel task" }).click();
  await expect(badge).toHaveText("Canceled");
  await expect(badge).toHaveClass(/text-status-canceled/);
  await c.getByRole("button", { name: "Restore" }).click();
  await expect(badge).toHaveText("Pending");

  // History records the changes.
  await c.getByRole("button", { name: "Details" }).click();
  await expect(c.getByRole("list", { name: "History" })).toContainText("status");
});

test("all five statuses come from the API with text and icon", async ({ page, request }) => {
  const tag = uid();
  const pending = await apiPost<{ id: string }>(request, "/tasks", { title: `S-pending ${tag}` });
  const inProgress = await apiPost<{ id: string }>(request, "/tasks", { title: `S-progress ${tag}` });
  const done = await apiPost<{ id: string }>(request, "/tasks", { title: `S-done ${tag}` });
  const canceled = await apiPost<{ id: string }>(request, "/tasks", { title: `S-canceled ${tag}` });
  await apiPost(request, `/tasks/${inProgress.id}/transition`, { to: "in_progress" });
  await apiPost(request, `/tasks/${done.id}/transition`, { to: "completed" });
  await apiPost(request, `/tasks/${canceled.id}/transition`, { to: "canceled" });
  await apiPost(request, "/tasks", { title: `S-missed ${tag}`, deadline_at: new Date(Date.now() - 60_000).toISOString() }); // missed today: shown under Canceled
  expect(pending.id).toBeTruthy();

  await openScreen(page, "/tasks", "Tasks");
  const expected: [string, string][] = [
    [`S-pending ${tag}`, "Pending"],
    [`S-progress ${tag}`, "In progress"],
    [`S-done ${tag}`, "Completed"],
    [`S-canceled ${tag}`, "Canceled"],
    [`S-missed ${tag}`, "Missed"],
  ];
  for (const [title, label] of expected) {
    const badge = card(page, title).locator("span[data-status]");
    await expect(badge).toHaveText(label);
    await expect(badge.locator("svg")).toBeVisible();
  }
});

test("the board has To do, Done and Canceled columns; finishing a task moves it", async ({ page, request }) => {
  const tag = uid();
  await apiPost(request, "/tasks", { title: `F-open ${tag}` });
  const t2 = await apiPost<{ id: string }>(request, "/tasks", { title: `F-done ${tag}` });
  await apiPost(request, `/tasks/${t2.id}/transition`, { to: "completed" });
  const t3 = await apiPost<{ id: string }>(request, "/tasks", { title: `F-cancel ${tag}` });
  await apiPost(request, `/tasks/${t3.id}/transition`, { to: "canceled" });
  await openScreen(page, "/tasks", "Tasks");
  const col = (name: string) => page.getByTestId(`col-${name}`);
  await expect(col("todo").getByRole("heading", { name: /To do/ })).toBeVisible();
  await expect(card(page, `F-open ${tag}`)).toHaveCount(1);
  await expect(col("todo").locator('[data-testid="task-card"]', { hasText: `F-open ${tag}` })).toBeVisible();
  await expect(col("done").locator('[data-testid="task-card"]', { hasText: `F-done ${tag}` })).toBeVisible();
  await expect(col("canceled").locator('[data-testid="task-card"]', { hasText: `F-cancel ${tag}` })).toBeVisible();

  // Completing from To do moves the card to Done.
  await col("todo").locator('[data-testid="task-card"]', { hasText: `F-open ${tag}` }).getByRole("button", { name: "Complete" }).click();
  await expect(col("done").locator('[data-testid="task-card"]', { hasText: `F-open ${tag}` })).toBeVisible();

  // Dragging a card to another column changes its status.
  const dragTitle = `F-drag ${tag}`;
  await apiPost(request, "/tasks", { title: dragTitle });
  await page.reload();
  const dragged = col("todo").getByTestId("board-item").filter({ hasText: dragTitle });
  await dragged.dragTo(col("canceled"));
  await expect(col("canceled").locator('[data-testid="task-card"]', { hasText: dragTitle })).toBeVisible();
  await expect(page.getByText(`${dragTitle} moved to Canceled.`)).toBeVisible();
  // Canceled -> Done reopens and completes it.
  await page.reload();
  await col("canceled").getByTestId("board-item").filter({ hasText: dragTitle }).getByRole("heading").dragTo(col("done").getByRole("heading").first());
  await expect(col("done").locator('[data-testid="task-card"]', { hasText: dragTitle })).toBeVisible();

  // Done and Canceled are per day: yesterday's columns do not show today's work.
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(col("done").locator('[data-testid="task-card"]', { hasText: `F-done ${tag}` })).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(col("done").locator('[data-testid="task-card"]', { hasText: `F-done ${tag}` })).toBeVisible();
});

test("subtasks can be added and completed", async ({ page }) => {
  const title = `Parent ${uid()}`;
  await openScreen(page, "/tasks", "Tasks");
  await createViaUi(page, title);
  const c = card(page, title);
  await c.getByRole("button", { name: "Details" }).click();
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
  await c.getByRole("button", { name: "Delete" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete this task?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(c).toBeVisible();

  await c.getByRole("button", { name: "Delete" }).click();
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
  await card(page, title).getByRole("button", { name: "Delete" }).click();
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
  await expect(card(page, a)).toBeVisible();
  await dialog.getByLabel("Title").fill(b);
  await dialog.getByLabel("Title").press("Enter"); // Enter saves
  await expect(dialog).toBeHidden();
  await expect(card(page, b)).toBeVisible();
  const tasks = await apiGet<{ items: { title: string; deadline_at: string | null }[] }>(request, "/tasks?limit=500");
  expect(tasks.items.find((t) => t.title === a)?.deadline_at).not.toBeNull();
  expect(tasks.items.find((t) => t.title === b)?.deadline_at).toBeNull();
});
