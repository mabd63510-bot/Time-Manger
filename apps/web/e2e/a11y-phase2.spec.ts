import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { AXE_TAGS, LANGS, apiPost, openScreen, setLang, uid } from "./helpers";

// axe on every Phase 2 screen in en, he and ar (0 violations of any impact, stricter than serious/critical).
const screens = [
  { path: "/inbox", heading: "AI Inbox" },
  { path: "/documents", heading: "Documents" },
  { path: "/integrations", heading: "Integrations" },
  { path: "/analytics", heading: "Analytics" },
  { path: "/memory", heading: "Personal memory" },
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
    expect(count).toBe(5);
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

test("axe: inbox edit dialog, documents text dialog and reminder bell dialog (en)", async ({ page }) => {
  // Self-contained: upload a file whose text yields a document and one inbox proposal.
  await openScreen(page, "/documents", "Documents");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: `essay-${uid()}.txt`, mimeType: "text/plain", buffer: Buffer.from(`Essay draft ${uid()} due 2031-05-05
Notes.`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText("Imported");
  await openScreen(page, "/inbox", "AI Inbox");
  await page.getByRole("button", { name: "Edit" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe(page);
  await page.keyboard.press("Escape");

  await openScreen(page, "/documents", "Documents");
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
  await apiPost(request, "/tasks", { title, estimated_minutes: 60, deadline_at: new Date(Date.now() + 15 * 86400_000).toISOString() });
  await openScreen(page, "/tasks", "Tasks");
  const card = page.locator('[data-testid="task-card"]', { hasText: title });
  await card.getByRole("button", { name: "Details" }).click();
  await axe(page);
  await card.getByRole("button", { name: "Suggest work sessions" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Find sessions" }).click();
  await expect(page.getByTestId("suggest-result")).toBeVisible();
  await axe(page);
});
