import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { AXE_TAGS, apiPost, desktopOnly, openScreen, screens, taskMenu, todayAtUtc, uid } from "./helpers";

const mobileScreens = new Set(["dashboard", "calendar", "tasks"]);

for (const s of screens) {
  test(`axe: ${s.slug} has no violations`, async ({ page }, info) => {
    test.skip(info.project.name === "mobile" && !mobileScreens.has(s.slug), "mobile covers 3 screens");
    await openScreen(page, s.path, s.heading);
    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
}

test("axe: dashboard with ASTA panel open", async ({ page }) => {
  await openScreen(page, "/", "Home");
  await page.getByRole("button", { name: "Open ASTA assistant" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: dashboard and calendar in Hebrew (RTL)", async ({ page }) => {
  await openScreen(page, "/", "Home");
  await page.getByRole("banner").getByRole("button", { name: "עברית" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  let results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.goto("/calendar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".fc")).toBeVisible();
  results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: tasks with data, expanded details and the task dialog open", async ({ page, request }, info) => {
  test.skip(desktopOnly(info), "desktop covers the data screens");
  const title = `A11y task ${uid()}`;
  const task = await apiPost<{ id: string }>(request, "/tasks", { title, priority: "urgent", category: "study" });
  await apiPost(request, `/tasks/${task.id}/subtasks`, { title: "A11y subtask" });
  await openScreen(page, "/tasks", "Tasks");
  await taskMenu(page, page.locator('[data-testid="task-card"]', { hasText: title }), "Details");
  await expect(page.getByRole("dialog")).toContainText("A11y subtask");
  let results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
  await page.getByRole("button", { name: "New task" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: calendar with events and sessions, and the session dialog", async ({ page, request }, info) => {
  test.skip(desktopOnly(info), "desktop covers the data screens");
  const task = await apiPost<{ id: string }>(request, "/tasks", { title: `A11y cal ${uid()}` });
  await apiPost(request, "/work-sessions", { task_id: task.id, start_at: todayAtUtc(10).toISOString(), end_at: todayAtUtc(10, 30).toISOString() });
  await apiPost(request, "/events", { title: `A11y event ${uid()}`, start_at: todayAtUtc(12).toISOString(), end_at: todayAtUtc(12, 15).toISOString() });
  await openScreen(page, "/calendar", "Calendar");
  await expect(page.locator(".fc-event").first()).toBeVisible();
  let results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.getByRole("button", { name: "New work session" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: Home with notes, the open This week numbers and the note dialog", async ({ page, request }, info) => {
  test.skip(desktopOnly(info), "desktop covers the data screens");
  await apiPost(request, "/notes", { title: `A11y note ${uid()}`, body: "text", folder: "F", tags: ["x"], pinned: true });
  await openScreen(page, "/", "Home");
  await page.getByTestId("week-tile").getByRole("button", { name: "More numbers" }).click();
  await expect(page.getByTestId("week-details")).toBeVisible();
  let results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  await page.getByTestId("quick-notes").getByRole("button", { name: "Full note" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});

test("axe: settings with preferences loaded", async ({ page }, info) => {
  test.skip(desktopOnly(info), "desktop covers the data screens");
  await openScreen(page, "/settings", "Settings");
  await expect(page.getByLabel("Time zone")).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
});
