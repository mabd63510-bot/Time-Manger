import { test, expect } from "@playwright/test";
import { apiPost, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("a long Overdue strip draws the first 12 and opens all on request; the count is the full count", async ({ page, request }) => {
  const tag = uid();
  const now = Date.now();
  for (let i = 0; i < 15; i++) await apiPost(request, "/tasks", { title: `Late ${tag} ${i}`, deadline_at: new Date(now - (i + 2) * 3600_000).toISOString() });
  await openScreen(page, "/tasks", "Tasks");
  const strip = page.getByTestId("strip-overdue");
  const total = Number((await strip.getByRole("heading", { level: 2 }).innerText()).match(/(\d+)\s*$/)![1]);
  expect(total).toBeGreaterThanOrEqual(15);
  await expect(strip.locator("li")).toHaveCount(12);
  const all = strip.getByTestId("strip-overdue-all");
  await expect(all).toHaveText(`Show all ${total}`);
  await all.click();
  await expect(strip.locator("li")).toHaveCount(total);
  await expect(all).toHaveAttribute("aria-expanded", "true");
  await all.click();
  await expect(strip.locator("li")).toHaveCount(12);
});
