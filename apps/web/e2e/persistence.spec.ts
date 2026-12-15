import { test, expect } from "@playwright/test";
import { apiPost, desktopOnly, openScreen, uid } from "./helpers";

// Backend restart persistence: the wrapper in e2e/support/backend.mjs stops the real API process and
// starts a new one on the same data directory (new session token); the dev proxy re-reads the token.
test("data survives an API process restart", async ({ page, request }, info) => {
  test.skip(desktopOnly(info), "runs once, on the desktop project");
  const tag = uid();
  const task = await apiPost<{ id: string }>(request, "/tasks", { title: `Restart task ${tag}`, priority: "high" });
  await apiPost(request, "/notes", { title: `Restart note ${tag}`, body: "kept" });
  await apiPost(request, "/events", {
    title: `Restart event ${tag}`,
    // Far in the future so work sessions confirmed by other specs never overlap it.
    start_at: new Date(Date.UTC(2037, 2, 3, 10, 0)).toISOString(),
    end_at: new Date(Date.UTC(2037, 2, 3, 11, 0)).toISOString(),
  });

  const res = await fetch(`http://127.0.0.1:${process.env.E2E_CONTROL_PORT ?? "8766"}/restart`, { method: "POST" });
  expect(res.status).toBe(200);

  await openScreen(page, "/tasks", "Tasks");
  await expect(page.locator('[data-testid="task-card"]', { hasText: `Restart task ${tag}` })).toBeVisible();
  await openScreen(page, "/", "Home");
  await page.getByTestId("quick-notes").getByRole("searchbox", { name: "Search notes" }).fill(tag);
  await expect(page.getByTestId("note-row").filter({ hasText: `Restart note ${tag}` })).toBeVisible();
  // the old task id still resolves through the new process
  const again = await request.get(`/api/v1/tasks/${task.id}`, { headers: { "X-Time-Manger-Client": "web" } });
  expect(again.status()).toBe(200);
});
