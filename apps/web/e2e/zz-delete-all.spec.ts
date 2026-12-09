import { test, expect } from "@playwright/test";
import { apiGet, apiPost, openScreen, uid } from "./helpers";

// Runs last (file name) because it wipes the shared test workspace.
test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("delete all my data with the typed phrase, keeping the backups when asked", async ({ page, request }) => {
  await apiPost(request, "/tasks", { title: `Doomed ${uid()}` });
  await apiPost(request, "/data/backups", {});
  await openScreen(page, "/settings", "Settings");
  await page.getByRole("tab", { name: "Data and privacy" }).click();
  await page.getByRole("button", { name: "Delete all my data…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Keep my backups" }).check();
  await dialog.getByLabel(/Type DELETE ALL MY DATA/).fill("DELETE ALL MY DATA");
  await dialog.getByRole("button", { name: "Delete everything" }).click();
  const result = page.getByTestId("delete-result");
  await expect(result).toContainText("All data was deleted.");
  await expect(result).toContainText("Backups kept:");
  const tasks = await apiGet<{ items: unknown[] }>(request, "/tasks?limit=500");
  expect(tasks.items).toEqual([]);
  const backups = await apiGet<{ items: unknown[] }>(request, "/data/backups");
  expect(backups.items.length).toBeGreaterThan(0);
});
