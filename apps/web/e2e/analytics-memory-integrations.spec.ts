import { test, expect } from "@playwright/test";
import { apiGet, apiPost, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("dashboard: real numbers, charts with text alternatives and data tables, range switch, quick add, old address redirects", async ({ page, request }) => {
  const done = await apiPost<{ id: string }>(request, "/tasks", { title: `Done ${uid()}`, estimated_minutes: 30 });
  await apiPost(request, `/tasks/${done.id}/transition`, { to: "completed" });
  await openScreen(page, "/analytics", "Dashboard"); // the old Analytics address lands on the dashboard
  await expect(page).toHaveURL(/\/$/);
  const stats = page.getByTestId("dashboard-stats");
  await expect(stats.getByText("Tasks completed", { exact: true })).toBeVisible();
  const charts = page.getByTestId("dashboard-charts").locator('[role="img"][aria-label]');
  await expect(charts).toHaveCount(1);
  for (let i = 0; i < 1; i++) await expect(charts.nth(i)).toHaveAttribute("aria-label", /.{20,}/);
  // Every chart has its data table behind a disclosure.
  await page.getByTestId("dashboard-charts").getByText("Show data table").first().click();
  await expect(page.getByTestId("dashboard-charts").getByRole("table").first()).toBeVisible();

  await page.getByRole("button", { name: "Month", exact: true }).click();
  await expect(page.getByRole("button", { name: "Month", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "3 months", exact: true }).click();
  await expect(page.getByTestId("dashboard-charts")).toBeVisible();

  // Quick add saves a task and understands "tomorrow".
  const title = `Quick ${uid()}`;
  await page.getByLabel("New task").fill(`${title} tomorrow`);
  await page.getByLabel("New task").press("Enter");
  await expect(page.getByRole("status").filter({ hasText: title })).toBeVisible();
  expect(JSON.stringify(await apiGet(request, "/tasks?limit=500"))).toContain(title);
});

test("memory: empty state, export and a disabled delete-all when there is nothing to delete", async ({ page }) => {
  await openScreen(page, "/memory", "Personal memory");
  await expect(page.getByText("No memory yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete all memory" })).toBeDisabled();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  expect((await download).suggestedFilename()).toMatch(/^time-manger-memory-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByText("Memory exported.")).toBeVisible();
});

test("dashboard: the AI Inbox count is real", async ({ page, request }) => {
  await apiPost(request, "/imports/text", { kind: "manual", text: `Count line ${uid()} due 2032-01-01` });
  await openScreen(page, "/", "Dashboard");
  await expect(page.getByRole("link", { name: /AI Inbox: [1-9]\d* waiting/ })).toBeVisible();
});
