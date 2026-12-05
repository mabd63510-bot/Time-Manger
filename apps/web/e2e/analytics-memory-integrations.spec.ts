import { test, expect } from "@playwright/test";
import { apiPost, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("analytics: real numbers, charts with text alternatives and data tables, day and week ranges", async ({ page, request }) => {
  const done = await apiPost<{ id: string }>(request, "/tasks", { title: `Done ${uid()}`, estimated_minutes: 30 });
  await apiPost(request, `/tasks/${done.id}/transition`, { to: "completed" });
  await openScreen(page, "/analytics", "Analytics");
  const summary = page.getByTestId("analytics-summary");
  await expect(summary).toBeVisible();
  await expect(summary.getByText("Tasks completed", { exact: true })).toBeVisible();
  // Every chart has a text alternative.
  const charts = summary.locator('[role="img"][aria-label]');
  await expect(charts).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(charts.nth(i)).toHaveAttribute("aria-label", /.{20,}/);
  // Data tables exist behind a disclosure.
  await summary.getByText("Show data table").first().click();
  await expect(summary.getByRole("table").first()).toBeVisible();
  await expect(summary.getByRole("table", { name: "Data table: estimate accuracy per category" })).toBeVisible();

  await page.getByRole("button", { name: "Day", exact: true }).click();
  await expect(page.getByTestId("analytics-summary")).toContainText("1 days");
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(page.getByTestId("analytics-summary")).toBeVisible();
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

test("integrations: working adapters come from the API, every connector is honestly planned", async ({ page }) => {
  await openScreen(page, "/integrations", "Integrations");
  const adapters = page.getByTestId("adapter-card");
  await expect(adapters.first()).toBeVisible();
  const kinds = await adapters.evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
  expect(kinds).toEqual(expect.arrayContaining(["pasted_text", "pdf", "ics", "docx"]));
  for (const a of await adapters.all()) await expect(a).toContainText("Working");
  const planned = page.getByTestId("planned-card");
  await expect(planned).toHaveCount(12);
  for (const p of await planned.all()) await expect(p).toContainText("Planned");
  await expect(page.getByRole("button", { name: "Connect" })).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Not connected")).toHaveCount(0);
});

test("dashboard: the AI Inbox count is real", async ({ page, request }) => {
  await apiPost(request, "/imports/text", { kind: "manual", text: `Count line ${uid()} due 2032-01-01` });
  await openScreen(page, "/", "Dashboard");
  await expect(page.getByText(/\d+ proposed items are waiting for your review/)).toBeVisible();
});
