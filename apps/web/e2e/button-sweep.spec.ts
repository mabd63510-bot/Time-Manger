import { test, expect, type Page } from "@playwright/test";
import { apiPost, openScreen, todayAtUtc, uid } from "./helpers";

// Step 3 of the 2026-12-12 QA pass: on every screen, every button that does not delete, send or
// replace data is pressed once. None may crash the page, log an error or leave it unusable.
// Buttons that change data on purpose have their own tests (tasks, calendar, documents, data).
test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");
test.setTimeout(240_000);

const RISKY =
  /delete|remove|restore|reset|erase|clear|wipe|forget|export|backup|disconnect|sign out|log out|import|upload|sync|refresh feed|send|approve|reject|complete|cancel task|mark all|didn.t happen|attended|done|move to today|do today|finish|start over|skip setup|run|confirm|install|download|switch language|english|עברית|العربية/i;

const places = [
  { path: "/", heading: "Home" },
  { path: "/calendar", heading: "Calendar" },
  { path: "/tasks", heading: "Tasks" },
  ...["profile", "general", "connections", "documents", "ai", "data", "about"].map((s) => ({
    path: `/settings?section=${s}`,
    heading: "Settings",
  })),
];

async function closeOverlays(page: Page) {
  for (let i = 0; i < 3; i++) {
    const open = page.locator('dialog[open], [role="dialog"]:visible, [role="menu"]:visible');
    if ((await open.count()) === 0) return;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }
}

for (const place of places) {
  test(`sweep: every safe button on ${place.path} works without errors`, async ({
    page,
    request,
  }) => {
    const tag = uid();
    // Sample data for the screens; removed again at the end so later tests start from a clean day.
    const task = await apiPost<{ id: string }>(request, "/tasks", { title: `Sweep task ${tag}` });
    const event = await apiPost<{ id: string }>(request, "/events", {
      title: `Sweep event ${tag}`,
      start_at: todayAtUtc(13).toISOString(),
      end_at: todayAtUtc(14).toISOString(),
      allow_conflict: true,
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      // A refused request is reported by the app itself; only script errors count here.
      if (m.type() === "error" && !/Failed to load resource/.test(m.text()))
        errors.push(`console: ${m.text()}`);
    });
    test.info().annotations.push({ type: "cleanup", description: `${task.id} ${event.id}` });
    try {
      await sweep(page, place, errors);
    } finally {
      const headers = { "X-Time-Manger-Client": "web" };
      await request.delete(`/api/v1/events/${event.id}?confirm=true`, { headers });
      await request.delete(`/api/v1/tasks/${task.id}?confirm=true`, { headers });
    }
  });
}

async function sweep(page: Page, place: { path: string; heading: string }, errors: string[]) {
  await openScreen(page, place.path, place.heading);

  const names = new Set<string>();
  for (const b of await page.locator("main button:visible, main a[href]:visible").all()) {
    const name = ((await b.getAttribute("aria-label")) || (await b.innerText()) || "")
      .trim()
      .replace(/\s+/g, " ");
    if (name && !RISKY.test(name) && name.length < 60) names.add(name);
  }
  const pressed: string[] = [];
  for (const name of names) {
    await openScreen(page, place.path, place.heading);
    const target = page
      .locator("main")
      .getByRole("button", { name, exact: true })
      .or(page.locator("main").getByRole("link", { name, exact: true }))
      .first();
    if (!(await target.isVisible()) || !(await target.isEnabled())) continue;
    await target
      .click({ timeout: 5_000 })
      .catch((e: Error) => errors.push(`click "${name}": ${e.message.split("\n")[0]}`));
    pressed.push(name);
    await page.waitForTimeout(200);
    await closeOverlays(page);
    // The app shell is still there: no white screen after the click.
    await expect(
      page.getByRole("navigation", { name: "Main" }).first(),
      `after "${name}"`,
    ).toBeAttached();
  }
  test
    .info()
    .annotations.push({
      type: "pressed",
      description: `${pressed.length}: ${pressed.join(" | ")}`,
    });
  // About and AI hold only text, links and data-changing buttons (export, delete), tested elsewhere.
  if (!/section=(about|ai)$/.test(place.path))
    expect(pressed.length, "found buttons to press").toBeGreaterThan(0);
  expect(errors, `errors on ${place.path}`).toEqual([]);
}
