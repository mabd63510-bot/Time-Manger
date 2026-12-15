import { test, expect, type Page } from "@playwright/test";
import { apiGet, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

// Notes live on Home (the Notes page was removed, 2026-12-15): Quick note, recent notes, search, open/edit/delete.
const box = (page: Page) => page.getByTestId("quick-notes");
const note = (page: Page, title: string) => box(page).getByTestId("note-row").filter({ hasText: title });
// Home lists the latest few notes (pinned first); other tests add notes too, so look a note up by a word in it.
const find = (page: Page, text: string) => box(page).getByRole("searchbox", { name: "Search notes" }).fill(text);

test("quick note: type and save, then search, pin, edit and delete it from Home", async ({ page, request }) => {
  const tag = uid();
  const title = `Note ${tag}`;
  await openScreen(page, "/", "Home");
  // the old address opens Home
  await page.goto("/notes");
  await expect(page).toHaveURL(/\/$/);
  await box(page).getByLabel("Quick note").fill(`${title}\nQuarterly zebrafish${tag} review`);
  await box(page).getByRole("button", { name: "Save note" }).click();
  await expect(box(page).getByRole("status")).toContainText(title);
  await find(page, tag);
  await expect(note(page, title)).toBeVisible();
  const saved = (await apiGet<{ items: { title: string; excerpt: string }[] }>(request, "/notes?limit=200")).items.find((n) => n.title === title);
  expect(saved?.excerpt).toContain(`zebrafish${tag}`);

  // persists
  await page.reload();
  await find(page, tag);
  await expect(note(page, title)).toBeVisible();

  // full-text search: prefix of a word in the text
  const search = box(page).getByRole("searchbox", { name: "Search notes" });
  await search.fill(`zebrafish${tag.slice(0, 4)}`);
  await expect(note(page, title)).toBeVisible();
  await search.fill(`nomatch${uid()}`);
  await expect(box(page).getByText("No notes match", { exact: true })).toBeVisible();
  await search.fill(tag);
  await expect(note(page, title)).toBeVisible();

  // open: the full note, with folder, tags and pin
  await note(page, title).getByRole("button", { name: `Open note: ${title}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Note text")).toHaveValue(new RegExp(`zebrafish${tag}`));
  await dialog.getByLabel("Folder").fill("Study");
  await dialog.getByLabel("Tags", { exact: true }).fill(`alpha${tag}, beta`);
  await dialog.getByLabel("Pinned").check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(note(page, title).getByLabel("Pinned")).toBeVisible();

  // edit
  await note(page, title).getByRole("button", { name: `Edit note: ${title}` }).click();
  await dialog.getByLabel("Title").fill(`${title} edited`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const edited = note(page, `${title} edited`);
  await expect(edited).toBeVisible();

  // delete asks first
  await edited.getByRole("button", { name: `Delete note: ${title} edited` }).click();
  await expect(dialog).toContainText("Delete this note?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(edited).toBeVisible();
  await edited.getByRole("button", { name: `Delete note: ${title} edited` }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(edited).toHaveCount(0);
  await page.reload();
  await find(page, tag);
  await expect(box(page).getByText("No notes match", { exact: true })).toBeVisible();
  await expect(edited).toHaveCount(0);
});

test("full note window from Home, and Hebrew note text is searchable", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/", "Home");
  await box(page).getByRole("button", { name: "Full note" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(`עברית ${tag}`);
  await dialog.getByLabel("Note text").fill("סיכום שיעור אלגברה לינארית");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await box(page).getByRole("searchbox", { name: "Search notes" }).fill("אלגברה");
  await expect(note(page, `עברית ${tag}`)).toBeVisible();
});
