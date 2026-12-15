import { test, expect } from "@playwright/test";
import { apiPost, getPrefs, localDayAt, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const accent = (page: import("@playwright/test").Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--tm-color-accent").trim());

test("the whole app takes the color of the event happening now; Settings can turn it off", async ({ page, request }) => {
  const id = uid();
  const prefs = await getPrefs(request);
  const cat = await apiPost<{ id: string }>(request, "/categories", { name: `Now ${id}`, color_token: "category-7" });
  const now = Date.now();
  const ev = await apiPost<{ id: string }>(request, "/events", {
    title: `Happening ${id}`,
    start_at: new Date(now - 10 * 60_000).toISOString(),
    end_at: new Date(now + 20 * 60_000).toISOString(),
    timezone: prefs.timezone,
    is_fixed: true,
    allow_conflict: true,
    category_id: cat.id,
  });
  try {
    // any page, not only Home
    await openScreen(page, "/tasks", "Tasks");
    await expect(page.locator("html")).toHaveAttribute("data-event-theme", "7");
    await expect.poll(() => accent(page)).toMatch(/90,\s*107,\s*18|#5a6b12/i);
    // the selected menu item follows
    const pill = page.getByRole("navigation").getByRole("link", { name: "Tasks" }).first();
    await expect.poll(() => pill.evaluate((el) => getComputedStyle(el).color)).toBe("rgb(90, 107, 18)");

    // a reload starts in the same color (remembered until the event ends)
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset["eventTheme"])).toBe("7");

    // Settings → General: off brings back the calm blue
    await openScreen(page, "/settings?section=general", "Settings");
    const sw = page.getByRole("switch", { name: "Color the app with the current event" });
    await expect(sw).toBeChecked();
    await sw.click();
    await expect(page.locator("html")).not.toHaveAttribute("data-event-theme", /.*/);
    await expect.poll(() => accent(page)).toMatch(/43,\s*102,\s*201|#2b66c9/i);
    await sw.click();
    await expect(page.locator("html")).toHaveAttribute("data-event-theme", "7");
  } finally {
    await request.delete(`/api/v1/events/${ev.id}?confirm=true`, { headers: { "X-Time-Manger-Client": "web" } });
  }
});

test("calendar day and week run 06:00–24:00; an earlier event is listed above the grid and opens", async ({ page, request }) => {
  const id = uid();
  const prefs = await getPrefs(request);
  await apiPost(request, "/events", {
    title: `Dawn ${id}`,
    start_at: localDayAt(prefs.timezone, 0, "04:30"),
    end_at: localDayAt(prefs.timezone, 0, "05:15"),
    timezone: prefs.timezone,
    is_fixed: true,
    allow_conflict: true,
  });
  await openScreen(page, "/calendar", "Calendar");
  await page.getByRole("radio", { name: "Week", exact: true }).or(page.getByRole("button", { name: "Week", exact: true })).first().click();
  const labels = page.locator(".fc-timegrid-slot-label[data-time]");
  await expect(labels.first()).toHaveAttribute("data-time", "06:00:00");
  await expect(labels.last()).toHaveAttribute("data-time", /^23:/);
  // not on the grid, but in the "Before 6:00" strip
  await expect(page.locator(".fc-timegrid .fc-event", { hasText: `Dawn ${id}` })).toHaveCount(0);
  const strip = page.getByTestId("early-strip");
  await expect(strip).toContainText("Before 6:00");
  await strip.getByTestId("early-item").filter({ hasText: `Dawn ${id}` }).click();
  await expect(page.getByRole("dialog", { name: "Edit event" }).getByLabel("Title")).toHaveValue(`Dawn ${id}`);
});
