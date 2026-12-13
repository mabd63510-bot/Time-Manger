import { test, expect, type Page } from "@playwright/test";
import { apiPost, openScreen, todayAtUtc, uid } from "./helpers";

// Step 3 of the 2026-12-12 QA pass: the everyday controls of each screen do their job.
test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return errors;
}

test("calendar: Day, Week, Month and List views; Previous, Next and Today move the period", async ({
  page,
  request,
}) => {
  const errors = watchErrors(page);
  const title = `Views ${uid()}`;
  await apiPost(request, "/events", {
    title,
    start_at: todayAtUtc(9).toISOString(),
    end_at: todayAtUtc(10).toISOString(),
  });
  await openScreen(page, "/calendar", "Calendar");
  const views = page.getByRole("group", { name: "Calendar view" });
  const heading = page.locator("h2[aria-live]");

  for (const [name, selector] of [
    ["Day", ".fc-timeGridDay-view"],
    ["Week", ".fc-timeGridWeek-view"],
    ["Month", ".fc-dayGridMonth-view"],
    ["List", ".fc-listWeek-view"],
  ] as const) {
    await views.getByRole("button", { name }).click();
    await expect(views.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(selector)).toBeVisible();
    await expect(
      page.locator(".fc-event, .fc-list-event", { hasText: title }).first(),
    ).toBeVisible();
  }

  await views.getByRole("button", { name: "Week" }).click();
  const thisWeek = await heading.innerText();
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(heading).not.toHaveText(thisWeek);
  await expect(page.locator(".fc-event", { hasText: title })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous period" }).click();
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(heading).not.toHaveText(thisWeek);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(heading).toHaveText(thisWeek);
  await expect(page.locator(".fc-event", { hasText: title }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("tasks: day navigation and the priority and category filters", async ({ page, request }) => {
  const errors = watchErrors(page);
  const tag = uid();
  const tomorrow = new Date(todayAtUtc(12).getTime() + 24 * 3600_000);
  await apiPost(request, "/tasks", {
    title: `High ${tag}`,
    priority: "high",
    category: `cat-a-${tag}`,
  });
  await apiPost(request, "/tasks", {
    title: `Low ${tag}`,
    priority: "low",
    category: `cat-b-${tag}`,
  });
  await apiPost(request, "/tasks", {
    title: `Tomorrow ${tag}`,
    priority: "medium",
    deadline_at: tomorrow.toISOString(),
  });
  await openScreen(page, "/tasks", "Tasks");
  const card = (t: string) => page.locator('[data-testid="task-card"]', { hasText: t });
  await expect(card(`High ${tag}`)).toBeVisible();
  await expect(card(`Low ${tag}`)).toBeVisible();

  const priority = page.getByLabel("Priority", { exact: true });
  await priority.selectOption("high");
  await expect(card(`High ${tag}`)).toBeVisible();
  await expect(card(`Low ${tag}`)).toHaveCount(0);
  await priority.selectOption("all");
  await page.getByLabel("Category", { exact: true }).selectOption(`cat-b-${tag}`);
  await expect(card(`Low ${tag}`)).toBeVisible();
  await expect(card(`High ${tag}`)).toHaveCount(0);
  await page.getByLabel("Category", { exact: true }).selectOption("all");
  await expect(card(`High ${tag}`)).toBeVisible();

  const day = page.getByTestId("board-day");
  const today = await day.innerText();
  // A task due tomorrow belongs to tomorrow only.
  await expect(card(`Tomorrow ${tag}`)).toHaveCount(0);
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(day).not.toHaveText(today);
  await expect(card(`Tomorrow ${tag}`)).toBeVisible();
  await expect(card(`High ${tag}`)).toHaveCount(0);
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(day).toHaveText(today);
  await expect(card(`Tomorrow ${tag}`)).toHaveCount(0);
  await page.getByRole("button", { name: "Next day" }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(day).toHaveText(today);
  expect(errors).toEqual([]);
});

test("settings: the search finds a section and opens it; every tab opens its own panel", async ({
  page,
}) => {
  const errors = watchErrors(page);
  await openScreen(page, "/settings", "Settings");
  const search = page.getByRole("searchbox", { name: "Search settings" });
  await search.fill("backup");
  const results = page.getByRole("list", { name: "Matching sections" });
  await results.getByRole("button", { name: "Data and privacy" }).click();
  await expect(page.getByRole("tab", { name: "Data and privacy" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(search).toHaveValue("");
  await expect(page.getByRole("heading", { name: "Backups" })).toBeVisible();

  await search.fill("zzzz-nothing");
  await expect(results).toContainText("No matching section.");
  await search.fill("");

  for (const name of [
    "Profile",
    "General",
    "Connections",
    "Documents",
    "AI and memory",
    "Data and privacy",
    "About",
  ]) {
    const tab = page.getByRole("tab", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("tabpanel");
    await expect(panel).toBeVisible();
    await expect(panel).not.toBeEmpty();
    await expect(page).toHaveURL(/section=/);
  }
  await expect(page.getByRole("tabpanel")).toContainText("Time Manger");
  // The section survives a reload (it is in the address).
  await page.reload();
  await expect(page.getByRole("tab", { name: "About" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});
