import { test, expect, type Page } from "@playwright/test";
import { openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

const note = (page: Page, title: string) => page.locator('[data-testid="note-card"]', { hasText: title });

test("create, search, pin, edit and delete a note", async ({ page }) => {
  const tag = uid();
  const title = `Note ${tag}`;
  await openScreen(page, "/notes", "Notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Note text").fill(`# Heading\nQuarterly zebrafish${tag} review`);
  await dialog.getByLabel("Folder").fill("Study");
  await dialog.getByLabel("Tags", { exact: true }).fill(`alpha${tag}, beta`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(note(page, title)).toBeVisible();
  await expect(note(page, title)).toContainText("Study");
  await expect(note(page, title)).toContainText(`#alpha${tag}`);

  // persists
  await page.reload();
  await expect(note(page, title)).toBeVisible();

  // full-text search: prefix of a word in the body
  const search = page.getByRole("searchbox", { name: "Search notes" });
  await search.fill(`zebrafish${tag.slice(0, 4)}`);
  await expect(note(page, title)).toBeVisible();
  await search.fill(`nomatch${uid()}`);
  await expect(page.getByText("No notes match", { exact: true })).toBeVisible();
  await expect(note(page, title)).toHaveCount(0);
  await search.fill("");
  await expect(note(page, title)).toBeVisible();

  // pin
  await note(page, title).getByRole("button", { name: "Pin" }).click();
  await expect(note(page, title)).toContainText("Pinned");

  // edit loads the full body
  await note(page, title).getByRole("button", { name: "Edit" }).click();
  await expect(dialog.getByLabel("Note text")).toHaveValue(new RegExp(`zebrafish${tag}`));
  await dialog.getByLabel("Title").fill(`${title} edited`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const edited = note(page, `${title} edited`);
  await expect(edited).toBeVisible();

  // folder filter
  await page.getByLabel("Folder", { exact: true }).selectOption("Study");
  await expect(edited).toBeVisible();
  await page.getByLabel("Folder", { exact: true }).selectOption("");

  // delete asks first
  await edited.getByRole("button", { name: "Delete" }).click();
  await expect(dialog).toContainText("Delete this note?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(edited).toBeVisible();
  await edited.getByRole("button", { name: "Delete" }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(edited).toHaveCount(0);
  await page.reload();
  await expect(edited).toHaveCount(0);
});

test("Hebrew note text is searchable", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/notes", "Notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(`עברית ${tag}`);
  await dialog.getByLabel("Note text").fill("סיכום שיעור אלגברה לינארית");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("searchbox", { name: "Search notes" }).fill("אלגברה");
  await expect(note(page, `עברית ${tag}`)).toBeVisible();
});
