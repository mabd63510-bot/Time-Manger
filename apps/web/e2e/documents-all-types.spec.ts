import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import { apiGet, closeEventFinder, openScreen } from "./helpers";

// Step 3 of the 2026-12-12 QA pass: every supported file type is uploaded, its text is shown, it is
// found by a word only it contains, and it can be deleted. Each sample in fixtures/docs carries a
// unique animal name so a search proves the right text was read.
test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const dir = path.join(import.meta.dirname, "fixtures", "docs");
const types: { file: string; word: string }[] = [
  { file: "notes.txt", word: "zebrafish" },
  { file: "plan.md", word: "kangaroo" },
  { file: "syllabus.pdf", word: "walrus" },
  { file: "letter.docx", word: "platypus" },
  { file: "timetable.xlsx", word: "armadillo" },
  { file: "slides.pptx", word: "pelican" },
];

const row = (page: Page, name: string) =>
  page.locator('[data-testid="document-row"]', { hasText: name }).first();

async function upload(page: Page, file: string) {
  await page.getByLabel("File", { exact: true }).setInputFiles(path.join(dir, file));
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${file}”`);
  await closeEventFinder(page);
}

for (const { file, word } of types) {
  test(`documents: ${path.extname(file)} is uploaded, viewed, found by its words and deleted`, async ({
    page,
  }) => {
    await openScreen(page, "/settings?section=documents", "Settings");
    await upload(page, file);
    await expect(
      page.locator('[data-testid="import-job"]', { hasText: file }).first(),
    ).toHaveAttribute("data-status", "completed");

    await page.getByLabel("Search", { exact: true }).fill(word);
    await page.getByRole("search").getByRole("button", { name: "Search" }).click();
    await expect(row(page, file)).toBeVisible();
    await expect(page.locator('[data-testid="document-row"]')).toHaveCount(1); // only the file with that word

    await row(page, file).getByRole("button", { name: "View text" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(new RegExp(word, "i"));
    await dialog.getByRole("button", { name: "Close" }).click();

    await row(page, file).getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByTestId("doc-notice")).toContainText("Deleted");
    await expect(page.locator('[data-testid="document-row"]', { hasText: file })).toHaveCount(0);
  });
}

test("documents: a calendar file (.ics) imports its events into the calendar", async ({
  page,
  request,
}) => {
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByLabel("File", { exact: true }).setInputFiles(path.join(dir, "classes.ics"));
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText("classes.ics");
  await closeEventFinder(page);
  await expect(
    page.locator('[data-testid="import-job"]', { hasText: "classes.ics" }).first(),
  ).toHaveAttribute("data-status", "completed");
  const inbox = await apiGet(request, "/inbox?limit=200");
  const events = await apiGet(request, "/events?limit=500");
  const found =
    JSON.stringify(inbox).toLowerCase().includes("ocelot") ||
    JSON.stringify(events).toLowerCase().includes("ocelot");
  expect(found, "the .ics event shows up for review or in the calendar").toBeTruthy();
});

// Chat exports are messages, not documents: what they ask for goes to the review inbox.
test("documents: WhatsApp and Telegram chat exports are read into the review inbox", async ({
  page,
  request,
}) => {
  await openScreen(page, "/settings?section=documents", "Settings");
  // One review item per chat week; the messages themselves stay with the imported source.
  for (const [file, source] of [
    ["WhatsApp Chat with Study group.txt", "whatsapp_chat"],
    ["result.json", "telegram_json"],
  ] as const) {
    await upload(page, file);
    await expect(
      page.locator('[data-testid="import-job"]', { hasText: file }).first(),
    ).toHaveAttribute("data-status", "completed");
    const inbox = await apiGet<{ items: { status: string; provenance: { source: string } }[] }>(
      request,
      "/inbox?limit=200",
    );
    const mine = inbox.items.filter((i) => i.provenance.source === source);
    expect(mine.length, `${file} gave an item for review`).toBeGreaterThan(0);
    expect(mine.every((i) => i.status === "pending_review")).toBeTruthy();
  }
});

test("documents: a voice note without speech-to-text gives a clear message, not a crash", async ({
  page,
}) => {
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByLabel("File", { exact: true }).setInputFiles(path.join(dir, "voice-note.wav"));
  await page.getByRole("button", { name: "Upload and import" }).click();
  // Speech-to-text is off in the e2e backend: the job fails or is skipped with a readable reason.
  const notice = page.getByTestId("doc-notice").or(page.getByRole("alert")).first();
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText(/undefined|\[object|Traceback|500/);
});
