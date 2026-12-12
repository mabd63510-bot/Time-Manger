import { test, expect, type Page } from "@playwright/test";
import { closeEventFinder, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

async function pasteText(page: Page, title: string, text: string) {
  await page.getByLabel("Title (optional)").fill(title);
  await page.getByLabel("Text", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Import text" }).click();
}

const job = (page: Page, label: string) => page.locator('[data-testid="import-job"]', { hasText: label });

test("documents: upload a text file, see the job and the document, search it with a snippet, view and delete with confirmation", async ({ page }) => {
  const tag = uid();
  const name = `syllabus-${tag}.txt`;
  await openScreen(page, "/settings?section=documents", "Settings");
  await expect(page.getByTestId("max-size")).toContainText("Maximum file size");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(`Course ${tag} overview.
Submit the essay by 2031-06-30
Bring a laptop to class.`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${name}”`);
  await closeEventFinder(page);
  await expect(job(page, name).first()).toHaveAttribute("data-status", "completed");
  await expect(job(page, name).first()).toContainText("Completed");

  // Search with a snippet shown as untrusted text.
  await page.getByLabel("Search", { exact: true }).fill(`overview`);
  await page.getByRole("button", { name: "Search" }).click();
  const row = page.locator('[data-testid="document-row"]', { hasText: name }).first();
  await expect(row).toBeVisible();
  await expect(row.getByTestId("doc-snippet")).toContainText("Untrusted imported text");

  // View the extracted text in a dialog (plain text).
  await row.getByRole("button", { name: "View text" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Submit the essay by 2031-06-30");
  await dialog.getByRole("button", { name: "Close" }).click();

  // Delete asks first and cancel keeps the document.
  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText("Deleted");
  await expect(page.locator('[data-testid="document-row"]', { hasText: name })).toHaveCount(0);
});

test("documents: pasted text becomes an import job", async ({ page }) => {
  const title = `Pasted ${uid()}`;
  await openScreen(page, "/settings?section=documents", "Settings");
  await pasteText(page, title, "Read chapter 2 due 2031-06-30");
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${title}”`);
  await expect(job(page, title).first()).toHaveAttribute("data-status", "completed");
});

test("documents: upload a file with progress, an unsupported type is refused before upload, duplicates are reported", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/settings?section=documents", "Settings");
  const input = page.getByLabel("File", { exact: true });

  await input.setInputFiles({ name: "bad.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByText(/not supported/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and import" })).toBeDisabled();

  const buffer = Buffer.from(`Reading list ${tag}\nQuiz due 2031-07-01\n`);
  await input.setInputFiles({ name: `plan-${tag}.txt`, mimeType: "text/plain", buffer });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “plan-${tag}.txt”`);
  await closeEventFinder(page);
  await expect(job(page, `plan-${tag}.txt`).first()).toHaveAttribute("data-status", "completed");

  // The same content again: counted as a duplicate, not imported twice.
  await input.setInputFiles({ name: `plan-${tag}.txt`, mimeType: "text/plain", buffer });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice").filter({ hasText: "1 duplicates skipped" })).toBeVisible();
});

test("documents: a file name with non-Latin letters survives the percent-encoded header", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: `סילבוס-${tag}.txt`, mimeType: "text/plain", buffer: Buffer.from(`תוכנית\nהגשה עד 2031-08-01 ${tag}\n`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.locator('[data-testid="document-row"]', { hasText: `סילבוס-${tag}.txt` })).toBeVisible();
});
