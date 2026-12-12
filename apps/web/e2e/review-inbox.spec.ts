import { test, expect, type Page } from "@playwright/test";
import { apiGet, openScreen, uid } from "./helpers";

// Imports propose tasks, events and notes for review. The AI Inbox screen was removed, so the
// "To review" list in Settings → Documents is the only place to add or dismiss them.
// Runs on desktop and on the phone viewport: this was the "documents don't work" bug on the phone.

async function pasteText(page: Page, title: string, text: string) {
  await page.getByLabel("Title (optional)").fill(title);
  await page.getByLabel("Text", { exact: true }).fill(text);
  await page.getByRole("button", { name: "Import text" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`Imported “${title}”`);
}

const item = (page: Page, text: string) => page.getByTestId("review-item").filter({ hasText: text });

test("documents: what an import proposes shows up under To review and can be added or dismissed", async ({ page, request }) => {
  const tag = uid();
  await openScreen(page, "/settings?section=documents", "Settings");

  // Pasted text proposes a task; it appears in the list right after the import, with its date.
  await pasteText(page, `Mail ${tag}`, `Submit report ${tag} by 2031-06-30`);
  const proposal = item(page, `report ${tag}`);
  await expect(proposal).toBeVisible();
  await expect(proposal).toHaveAttribute("data-kind", "task");
  await expect(proposal).toContainText("When:");

  // Add creates the task and takes the item off the list.
  await proposal.getByRole("button", { name: "Add" }).click();
  await expect(page.getByTestId("review-notice")).toContainText(`Added: “Submit report ${tag}`);
  await expect(proposal).toHaveCount(0);
  const tasks = await apiGet<{ items: { title: string; deadline_at: string | null }[] }>(request, "/tasks?limit=500");
  const created = tasks.items.find((t) => t.title.includes(`report ${tag}`));
  expect(created, "the approved proposal became a task").toBeTruthy();
  expect(created?.deadline_at?.slice(0, 4)).toBe("2031");

  // Not needed dismisses without creating anything.
  await pasteText(page, `Mail2 ${tag}`, `Return books ${tag} by 2031-07-01`);
  const other = item(page, `books ${tag}`);
  await expect(other).toBeVisible();
  await other.getByRole("button", { name: "Not needed" }).click();
  await expect(page.getByTestId("review-notice")).toContainText("Removed from the list");
  await expect(other).toHaveCount(0);
  const after = await apiGet<{ items: { title: string }[] }>(request, "/tasks?limit=500");
  expect(after.items.some((t) => t.title.includes(`books ${tag}`))).toBe(false);
});

test("documents: a chat export that cannot be classified can be saved as a note", async ({ page, request }) => {
  const tag = uid();
  await openScreen(page, "/settings?section=documents", "Settings");
  const chat = { name: `Group ${tag}`, type: "personal_chat", id: 1, messages: [{ id: 1, type: "message", date: "2031-05-10T10:00:00", from: "Dana", text: `See you ${tag}` }] };
  await page.getByLabel("File", { exact: true }).setInputFiles({ name: `chat-${tag}.json`, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(chat)) });
  await page.getByRole("button", { name: "Upload and import" }).click();
  await expect(page.getByTestId("doc-notice")).toContainText(`chat-${tag}.json`);
  const proposal = item(page, `Group ${tag}`);
  await expect(proposal).toHaveAttribute("data-kind", "unclassified");
  await proposal.getByRole("button", { name: "Save as note" }).click();
  await expect(page.getByTestId("review-notice")).toContainText(`Group ${tag}`);
  await expect(proposal).toHaveCount(0);
  const notes = await apiGet<{ items: { title: string }[] }>(request, "/notes?limit=200");
  expect(notes.items.some((n) => n.title.includes(`Group ${tag}`))).toBe(true);
});
