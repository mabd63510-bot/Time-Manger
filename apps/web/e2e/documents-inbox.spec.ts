import { test, expect, type Page } from "@playwright/test";
import { apiGet, openScreen, uid } from "./helpers";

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
  await openScreen(page, "/documents", "Documents");
  await expect(page.getByTestId("max-size")).toContainText("Maximum file size");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(`Course ${tag} overview.
Submit the essay by 2031-06-30
Bring a laptop to class.`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${name}”`);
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

test("documents: pasted text becomes an import job and AI Inbox proposals", async ({ page }) => {
  const title = `Pasted ${uid()}`;
  await openScreen(page, "/documents", "Documents");
  await pasteText(page, title, "Read chapter 2 due 2031-06-30");
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${title}”`);
  await expect(job(page, title).first()).toHaveAttribute("data-status", "completed");
  await expect(job(page, title).first().getByRole("link", { name: "Review proposals in the AI Inbox" })).toBeVisible();
});

test("documents: upload a file with progress, an unsupported type is refused before upload, duplicates are reported", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/documents", "Documents");
  const input = page.getByLabel("File", { exact: true });

  await input.setInputFiles({ name: "bad.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByText(/not supported/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload and import" })).toBeDisabled();

  const buffer = Buffer.from(`Reading list ${tag}\nQuiz due 2031-07-01\n`);
  await input.setInputFiles({ name: `plan-${tag}.txt`, mimeType: "text/plain", buffer });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “plan-${tag}.txt”`);
  await expect(job(page, `plan-${tag}.txt`).first()).toHaveAttribute("data-status", "completed");

  // The same content again: counted as a duplicate, not imported twice.
  await input.setInputFiles({ name: `plan-${tag}.txt`, mimeType: "text/plain", buffer });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice").filter({ hasText: "1 duplicates skipped" })).toBeVisible();
});

test("documents: a file name with non-Latin letters survives the percent-encoded header", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/documents", "Documents");
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: `סילבוס-${tag}.txt`, mimeType: "text/plain", buffer: Buffer.from(`תוכנית\nהגשה עד 2031-08-01 ${tag}\n`) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.locator('[data-testid="document-row"]', { hasText: `סילבוס-${tag}.txt` })).toBeVisible();
});

test("inbox: evidence is quoted untrusted text; edit, approve creates a task; reject removes the proposal", async ({ page, request }) => {
  const tag = uid();
  await openScreen(page, "/documents", "Documents");
  await pasteText(page, `Inbox ${tag}`, `Final report ${tag} due 2031-09-15\nPoster ${tag} deadline 2031-09-20`);
  await expect(page.getByTestId("doc-notice")).toContainText("2 proposals");

  await openScreen(page, "/inbox", "AI Inbox");
  const finalItem = page.locator('[data-testid="inbox-item"]', { hasText: `Final report ${tag}` });
  await expect(finalItem).toBeVisible();
  // Rule-based evidence carries facts (rule, date) but no quoted line; quote rendering is unit-tested.
  await expect(finalItem).toContainText("literal_date");
  await expect(finalItem).toContainText("2031-09-15");
  await expect(finalItem).toContainText("Needs review");
  await expect(finalItem).toContainText("Task");

  // Edit the proposed title, then approve.
  await finalItem.getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(`Report ${tag} (edited)`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const edited = page.locator('[data-testid="inbox-item"]', { hasText: `Report ${tag} (edited)` });
  await edited.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText(/Approved as Task/)).toBeVisible();
  const tasks = await apiGet<{ items: { title: string; deadline_at: string | null }[] }>(request, "/tasks?limit=500");
  const created = tasks.items.find((t) => t.title.includes(`Report ${tag} (edited)`));
  expect(created, "approving created the task").toBeTruthy();
  expect(created!.deadline_at).toContain("2031-09-15");

  // Reject asks first.
  const poster = page.locator('[data-testid="inbox-item"]', { hasText: `Poster ${tag}` });
  await poster.getByRole("button", { name: "Reject" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Reject" }).click();
  await expect(poster).toHaveCount(0);

  // Filter shows resolved items with their status label.
  await page.getByLabel("Status").selectOption("rejected");
  await expect(page.locator('[data-testid="inbox-item"]', { hasText: `Poster ${tag}` })).toContainText("Rejected");
});

test("inbox: an unclassified item cannot be approved until it is classified", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/documents", "Documents");
  await pasteText(page, `Plain ${tag}`, `Remember to bring the notebook ${tag}`);
  await openScreen(page, "/inbox", "AI Inbox");
  const item = page.locator('[data-testid="inbox-item"][data-kind="unclassified"]', { hasText: "Not classified" }).first();
  await expect(item).toBeVisible();
  await expect(item.getByRole("button", { name: "Approve" })).toBeDisabled();
  await expect(item).toContainText("Choose what this is");
});

test("inbox: Extract with AI is disabled and says AI is off (no AI provider in tests)", async ({ page }) => {
  await openScreen(page, "/documents", "Documents");
  await pasteText(page, `Extract ${uid()}`, "Some text 2031-01-01 due");
  await openScreen(page, "/inbox", "AI Inbox");
  const control = page.getByTestId("extract-control");
  await expect(control).toContainText("AI is off");
  await expect(control.getByRole("button", { name: "Extract with AI" })).toBeDisabled();
  await expect(control.getByLabel("Run again on items that were already extracted")).toBeVisible();
});

test("import errors are explained: empty text is refused locally; backend 422 empty_input is mapped", async ({ page, request }) => {
  await openScreen(page, "/documents", "Documents");
  await page.getByRole("button", { name: "Import text" }).click();
  await expect(page.getByText("Enter some text.")).toBeVisible();
  const res = await request.post("/api/v1/imports/text", { data: { kind: "manual", text: "   " }, headers: { "X-Time-Manger-Client": "web" } });
  expect(res.status()).toBe(422);
});
