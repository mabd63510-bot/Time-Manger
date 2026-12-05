import { test, expect } from "@playwright/test";
import { apiGet, apiPost, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("settings > AI and voice shows the real read-only status and the env-based configuration note", async ({ page }) => {
  await openScreen(page, "/settings", "Settings");
  await page.getByRole("tab", { name: "AI and voice" }).click();
  const state = page.getByTestId("ai-settings-state");
  await expect(state).toHaveAttribute("data-availability", "off");
  await expect(state).toContainText("AI is off");
  await expect(page.getByText("TM_AI_PROVIDER")).toBeVisible();
  await expect(page.getByText("Speech-to-text", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("combobox")).toHaveCount(0); // read-only: nothing to change here
});

test("settings > Data: export downloads a zip, a backup can be created and restored after a confirmation", async ({ page, request }) => {
  const title = `Backup ${uid()}`;
  await apiPost(request, "/tasks", { title });
  await openScreen(page, "/settings", "Settings");
  await page.getByRole("tab", { name: "Data" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export data (zip)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^time-manger-export-\d{4}-\d{2}-\d{2}\.zip$/);
  await expect(page.getByTestId("data-notice")).toContainText("Export downloaded");

  await page.getByRole("button", { name: "Create backup" }).click();
  await expect(page.getByTestId("data-notice")).toContainText("Backup created");
  const rows = page.getByTestId("backup-row");
  await expect(rows.first()).toBeVisible();

  // Change data after the backup, then restore: the change is gone and a safety copy exists.
  const extra = await apiPost<{ id: string }>(request, "/tasks", { title: `After ${uid()}` });
  await rows.first().getByRole("button", { name: /^Restore:/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("A safety backup of the current data is made first");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect((await request.get(`/api/v1/tasks/${extra.id}`, { headers: { "X-Time-Manger-Client": "web" } })).ok()).toBeTruthy();

  await rows.first().getByRole("button", { name: /^Restore:/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore", exact: true }).click();
  await expect(page.getByTestId("data-notice")).toContainText("A safety copy of the previous data was saved as");
  expect((await request.get(`/api/v1/tasks/${extra.id}`, { headers: { "X-Time-Manger-Client": "web" } })).status()).toBe(404);
  const tasks = await apiGet<{ items: { title: string }[] }>(request, "/tasks?limit=500");
  expect(tasks.items.some((x) => x.title === title)).toBe(true);
  await expect(page.getByTestId("backup-row").filter({ hasText: "Safety copy" }).first()).toBeVisible();
});

test("settings > Data: delete-all needs the exact phrase and offers the backups choice (not executed here)", async ({ page }) => {
  await openScreen(page, "/settings", "Settings");
  await page.getByRole("tab", { name: "Data" }).click();
  await page.getByRole("button", { name: "Delete all my data…" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Delete everything" });
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByRole("radio", { name: /Also delete all backups/ })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: "Keep my backups" })).not.toBeChecked();
  await dialog.getByLabel(/Type DELETE ALL MY DATA/).fill("delete all my data");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(/Type DELETE ALL MY DATA/).fill("DELETE ALL MY DATA");
  await expect(confirm).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("settings > Audit log lists changes and filters by entity, actor and action", async ({ page, request }) => {
  const title = `Audited ${uid()}`;
  await apiPost(request, "/tasks", { title });
  await openScreen(page, "/settings", "Settings");
  await page.getByRole("tab", { name: "Audit log" }).click();
  const table = page.getByTestId("audit-table");
  await expect(table).toBeVisible();
  await expect(table).toContainText("task.create");
  // Free text is never stored in the log.
  await expect(table).not.toContainText(title);

  await page.getByLabel("Action").fill("category.create");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("status").filter({ hasText: /^Showing/ }).or(page.getByText("No entries match."))).toBeVisible();
  for (const code of await page.locator('[data-testid="audit-table"] tbody tr td:nth-child(3)').allInnerTexts()) expect(code).toContain("category.create");

  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByLabel("Actor").selectOption("system");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect
    .poll(async () => {
      const actors = await page.locator('[data-testid="audit-table"] tbody tr td:nth-child(2)').allInnerTexts();
      return actors.every((a) => a === "system");
    })
    .toBe(true);
});
