import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { AXE_TAGS, LANGS, apiPost, getPrefs, openScreen, setLang, showTaskDay, taskMenu, uid } from "./helpers";

// axe on every Phase 2 screen in en, he and ar (0 violations of any impact, stricter than serious/critical).
const screens = [
  { path: "/settings", heading: "Settings" },
] as const;

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "axe runs on the desktop project; mobile layout is covered by the reflow checks");

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
}

test.beforeAll(async ({ request }) => {
  const tag = uid();
  await apiPost(request, "/imports/text", { kind: "manual", title: `Axe ${tag}`, text: `Essay ${tag} due 2031-04-01\nPoster ${tag} by 2031-04-09` });
  await apiPost(request, "/categories", { name: `Axe cat ${tag}` });
});

for (const lang of LANGS) {
  for (const s of screens) {
    test(`axe: ${s.path} in ${lang.code}`, async ({ page }) => {
      await page.goto("/");
      await setLang(page, lang.code);
      await page.goto(s.path);
      await expect(page.locator("html")).toHaveAttribute("dir", lang.dir);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      await axe(page);
    });
  }

  test(`axe: settings tabs, ASTA panel and dialogs in ${lang.code}`, async ({ page }) => {
    await page.goto("/");
    await setLang(page, lang.code);
    await page.goto("/settings");
    const tabs = page.getByRole("tablist").getByRole("tab");
    const count = await tabs.count();
    expect(count).toBe(7);
    for (let i = 0; i < count; i++) {
      await tabs.nth(i).click();
      await page.waitForTimeout(300);
      await axe(page);
    }
    // ASTA panel in the AI-off state.
    await page.getByRole("button", { name: /ASTA/ }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.waitForTimeout(400);
    await axe(page);
  });
}

test("axe: documents text dialog and reminder bell dialog (en)", async ({ page }) => {
  // Self-contained: upload a file whose text yields a document and one inbox proposal.
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: `essay-${uid()}.txt`, mimeType: "text/plain", buffer: Buffer.from(`Essay draft ${uid()} due 2031-05-05
Notes.`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText("Imported");
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByRole("button", { name: "View text" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Essay draft");
  await axe(page);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: /^Reminders \(/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe(page);
});

test("axe: suggestion dialog with a result and the task details with reminders (en)", async ({ page, request }) => {
  const title = `AxeSuggest ${uid()}`;
  const deadline = new Date(Date.now() + 15 * 86400_000).toISOString();
  await apiPost(request, "/tasks", { title, estimated_minutes: 60, deadline_at: deadline });
  await openScreen(page, "/tasks", "Tasks");
  await showTaskDay(page, deadline, (await getPrefs(request)).timezone);
  const card = page.locator('[data-testid="task-card"]', { hasText: title });
  await taskMenu(page, card, "Details");
  await expect(page.getByRole("dialog").getByTestId("reminders-editor")).toBeVisible();
  await axe(page);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
  await card.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await axe(page);
  await page.getByRole("menuitem", { name: "Suggest work sessions" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Find sessions" }).click();
  await expect(page.getByTestId("suggest-result")).toBeVisible();
  await axe(page);
});
