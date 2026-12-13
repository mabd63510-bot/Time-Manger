import { test, expect, type Page } from "@playwright/test";
import { apiGet, apiPost, getPrefs, localDayAt, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

interface Cat {
  id: string;
  name: string;
  color_token: string;
}

const rows = (page: Page) => page.getByTestId("categories-settings").getByTestId("category-row");

test("many categories: find, assign in forms, filter tasks, clear an event's category, delete several", async ({ page, request }) => {
  const id = uid();
  const prefs = await getPrefs(request);
  // A long list, including Hebrew, Arabic and emoji names.
  const names = [`עבודה ${id}`, `دراسة ${id}`, `🏃 Sport ${id}`, ...Array.from({ length: 12 }, (_, i) => `Area ${i} ${id}`)];
  const cats: Cat[] = [];
  for (const name of names) cats.push(await apiPost<Cat>(request, "/categories", { name }));
  const ev = await apiPost<{ id: string }>(request, "/events", {
    title: `Workshop ${id}`,
    start_at: localDayAt(prefs.timezone, 0, "21:00"),
    end_at: localDayAt(prefs.timezone, 0, "21:30"),
    timezone: prefs.timezone,
    category_id: cats[0]!.id,
    is_fixed: false,
    allow_conflict: true,
  });

  // Settings: the find box narrows the long list; the same name in another case is refused.
  await openScreen(page, "/settings?section=general", "Settings");
  const settings = page.getByTestId("categories-settings");
  await settings.getByRole("searchbox", { name: "Find a category" }).fill(id);
  await expect(rows(page)).toHaveCount(names.length);
  await settings.getByRole("searchbox", { name: "Find a category" }).fill(`sport ${id}`);
  await expect(rows(page)).toHaveCount(1);
  await page.getByLabel("Name", { exact: true }).fill(`🏃 SPORT ${id}`);
  await page.getByRole("button", { name: "Add category" }).click();
  await expect(settings.getByText("A category with this name already exists.")).toBeVisible();

  // Task form: pick a category from the long menu; the Tasks filter shows only that category's tasks.
  const title = `Run ${id}`;
  await openScreen(page, "/tasks", "Tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New task" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Today", exact: true }).click();
  await dialog.getByTestId("task-category").getByRole("radio", { name: names[2]!, exact: true }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  const card = page.locator('[data-testid="task-card"]', { hasText: title });
  await expect(card.getByTestId("category-badge")).toHaveText(names[2]!);
  await page.locator("#f-category").selectOption({ label: names[2]! });
  await expect(page.locator('[data-testid="task-card"]')).toHaveCount(1);
  const box = await page.locator("#f-category").boundingBox();
  expect(box!.width).toBeLessThanOrEqual(11 * 16 + 1); // a long name never makes the filter huge

  // Event form: "No category" really clears the event's category.
  await page.goto(`/calendar?event=${ev.id}`);
  await page.getByTestId("ev-category").getByRole("radio", { name: "No category", exact: true }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await apiGet<{ category_id: string | null }>(request, `/events/${ev.id}`)).category_id).toBeNull();

  // Settings: select several and delete them; the task stays, with no category.
  await openScreen(page, "/settings?section=general", "Settings");
  await settings.getByRole("searchbox", { name: "Find a category" }).fill(id);
  await settings.getByRole("button", { name: "Select several" }).click();
  await settings.getByRole("button", { name: "Select all shown" }).click();
  await settings.getByRole("button", { name: `Delete selected (${names.length})` }).click();
  await page.getByRole("dialog", { name: `Delete ${names.length} categories?` }).getByRole("button", { name: "Delete" }).click();
  await expect(settings.getByText(`${names.length} categories deleted.`)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  const tasks = await apiGet<{ items: { title: string; category_id: string | null }[] }>(request, `/tasks?limit=500`);
  const run = tasks.items.find((x) => x.title === title);
  expect(run?.category_id).toBeNull();
});
