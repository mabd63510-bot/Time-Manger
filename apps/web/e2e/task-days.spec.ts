import { test, expect } from "@playwright/test";
import { apiPost, getPrefs, localDayAt, openScreen, uid } from "./helpers";

// The day rule of the Tasks board (bug found 2026-12-13: a task for 14/12 also showed on 13/12 and 15/12).
// A task shows on its deadline day in the owner's time zone and on each day it has a work session.
// Runs at desktop and phone size.
test("a task shows only on its deadline day, plus the days of its work sessions", async ({ page, request }) => {
  const tag = uid();
  const { timezone } = await getPrefs(request);
  // "Tomorrow" plays 14/12 and today 13/12: due at 00:30, 10:00 and 23:59 (a date-only deadline).
  for (const [name, hm] of [["early", "00:30"], ["mid", "10:00"], ["late", "23:59"]] as const)
    await apiPost(request, "/tasks", { title: `Day-${name} ${tag}`, deadline_at: localDayAt(timezone, 1, hm) });
  const planned = await apiPost<{ id: string }>(request, "/tasks", { title: `Day-planned ${tag}`, deadline_at: localDayAt(timezone, 6, "12:00"), estimated_minutes: 90 });
  await apiPost(request, "/work-sessions", { task_id: planned.id, start_at: localDayAt(timezone, 2, "10:00"), end_at: localDayAt(timezone, 2, "11:30"), allow_conflict: true });

  await openScreen(page, "/tasks", "Tasks");
  const cards = page.locator('[data-testid="task-card"]', { hasText: tag });
  const todo = (name: string) => page.getByTestId("col-todo").locator('[data-testid="task-card"]', { hasText: `Day-${name} ${tag}` });
  const day = page.getByTestId("board-day");
  const step = async (dir: "Next day" | "Previous day") => {
    const before = await day.innerText();
    await page.getByRole("button", { name: dir }).click();
    await expect(day).not.toHaveText(before);
  };

  // Today (13/12): none of them.
  await expect(page.getByTestId("task-board")).toBeVisible();
  await expect(cards).toHaveCount(0);
  // Tomorrow (14/12): the three tasks due that day, earliest first; not the planned one.
  await step("Next day");
  await expect(todo("early")).toBeVisible();
  expect((await page.getByTestId("col-todo").locator('[data-testid="task-card"]').filter({ hasText: tag }).locator("h3").allInnerTexts())).toEqual([
    `Day-early ${tag}`,
    `Day-mid ${tag}`,
    `Day-late ${tag}`,
  ]);
  await expect(todo("late")).toContainText("end of day");
  await expect(todo("planned")).toHaveCount(0);
  // The day after (15/12): only the task with a work session that day, with its session time.
  await step("Next day");
  await expect(todo("planned")).toBeVisible();
  await expect(todo("planned")).toContainText("Session");
  await expect(cards).toHaveCount(1);
  // Back to 14/12 and to today: still the same.
  await step("Previous day");
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(cards).toHaveCount(0);
});
