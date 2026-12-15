import { test, expect, type Page } from "@playwright/test";
import { apiPost, getPrefs, localDayAt, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const view = (page: Page, name: string) => page.getByRole("radio", { name, exact: true }).or(page.getByRole("tab", { name, exact: true })).or(page.getByRole("button", { name, exact: true })).first();

test("calendar colors: month items keep their status color, list rows have no dashed lines, linked tasks stay inside their event", async ({ page, request }) => {
  const id = uid();
  const prefs = await getPrefs(request);
  const ev = await apiPost<{ id: string }>(request, "/events", {
    title: `Colors ${id}`,
    start_at: localDayAt(prefs.timezone, 0, "20:00"),
    end_at: localDayAt(prefs.timezone, 0, "21:00"),
    timezone: prefs.timezone,
    is_fixed: false,
    allow_conflict: true,
  });
  await apiPost(request, "/tasks", { title: `Linked ${id}`, event_id: ev.id, deadline_at: localDayAt(prefs.timezone, 0, "21:00") });
  await apiPost(request, "/tasks", { title: `Plain ${id}`, deadline_at: localDayAt(prefs.timezone, 0, "22:00") });

  await openScreen(page, "/calendar", "Calendar");
  await view(page, "Month").click();
  const block = page.locator(".fc-event", { hasText: `Colors ${id}` });
  await expect(block).toBeVisible();
  // a timed event in month view is a colored block, not an uncolored "dot" row
  const bg = await block.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
  await expect(block.getByTestId("linked-badge")).toHaveText("0/1");
  await expect(page.locator(".fc-event", { hasText: `Linked ${id}` })).toHaveCount(0);
  await expect(page.locator(".fc-event", { hasText: `Plain ${id}` })).toHaveCount(1);

  await view(page, "List").click();
  const row = page.locator(".fc-list-event", { hasText: `Plain ${id}` });
  await expect(row).toBeVisible();
  expect(await row.evaluate((el) => getComputedStyle(el).borderTopStyle)).not.toBe("dashed");
});

test("category colors: blocks take their category's tint, no category is dashed grey, every weekly repeat shows in month view", async ({ page, request }) => {
  const id = uid();
  const prefs = await getPrefs(request);
  const cat = await apiPost<{ id: string; color_token: string }>(request, "/categories", { name: `Tint ${id}`, color_token: "category-5" });
  await apiPost(request, "/events", {
    title: `Weekly ${id}`,
    start_at: localDayAt(prefs.timezone, 0, "07:00"),
    end_at: localDayAt(prefs.timezone, 0, "08:00"),
    timezone: prefs.timezone,
    is_fixed: true,
    allow_conflict: true,
    category_id: cat.id,
    recurrence_rule: "FREQ=WEEKLY",
  });
  await apiPost(request, "/events", {
    title: `Plain event ${id}`,
    start_at: localDayAt(prefs.timezone, 0, "05:00"),
    end_at: localDayAt(prefs.timezone, 0, "06:00"),
    timezone: prefs.timezone,
    is_fixed: true,
    allow_conflict: true,
  });

  await openScreen(page, "/calendar", "Calendar");
  await view(page, "Month").click();
  const weekly = page.locator(".fc-event", { hasText: `Weekly ${id}` });
  // a month shows 4 or more weeks: each repeat is its own block, not only the last one
  expect(await weekly.count()).toBeGreaterThanOrEqual(4);
  await expect(weekly.first()).toHaveClass(/tm-cat-5/);
  await expect(weekly.first().getByTestId("block-category")).toContainText(`Tint ${id}`);
  const plain = page.locator(".fc-event", { hasText: `Plain event ${id}` });
  await expect(plain).toHaveClass(/tm-cat-none/);
  expect(await plain.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  // the two blocks really look different
  const [a, b] = await Promise.all([weekly.first().evaluate((el) => getComputedStyle(el).backgroundColor), plain.evaluate((el) => getComputedStyle(el).backgroundColor)]);
  expect(a).not.toBe(b);
});
