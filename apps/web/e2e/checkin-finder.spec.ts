import { test, expect } from "@playwright/test";
import { apiPost, openScreen, uid } from "./helpers";

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "data flows run on the desktop project");

test("home check-in: yesterday's event and missed task are asked about and answered", async ({ page, request }) => {
  const tag = uid();
  const start = new Date(Date.now() - 26 * 3600_000);
  const end = new Date(start.getTime() + 3600_000);
  await apiPost(request, "/events", { title: `Dentist ${tag}`, start_at: start.toISOString(), end_at: end.toISOString(), timezone: "UTC", allow_conflict: true });
  await apiPost(request, "/tasks", { title: `Report ${tag}`, deadline_at: new Date(Date.now() - 20 * 3600_000).toISOString() });

  await openScreen(page, "/", "Home");
  const card = page.getByTestId("checkin-card");
  await expect(card.getByRole("heading", { name: "Since your last visit" })).toBeVisible();
  const ev = card.getByTestId("checkin-item").filter({ hasText: `Dentist ${tag}` });
  const task = card.getByTestId("checkin-item").filter({ hasText: `Report ${tag}` });
  await expect(ev).toContainText("Yesterday");
  await ev.getByRole("button", { name: "Attended" }).click();
  await task.getByRole("button", { name: "Move to today" }).click();
  await expect(ev).toContainText("Answered: attended");
  await expect(task).toContainText("Moved to today");

  // The answers are sent after a short wait; after a reload they are not asked again.
  await page.waitForResponse((r) => r.url().includes("/check-in/answers") && r.ok(), { timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByText(`Dentist ${tag}`).filter({ visible: true }).and(page.locator("[data-testid=checkin-item] *"))).toHaveCount(0);
  await expect(page.getByTestId("checkin-item").filter({ hasText: `Report ${tag}` })).toHaveCount(0);
});

test("event finder: pasted text → review screen → add the ticked events", async ({ page }) => {
  const tag = uid();
  await openScreen(page, "/settings?section=documents", "Settings");
  await page.getByLabel("Text", { exact: true }).fill(`Every Monday 18:00-19:00 Gym ${tag}\nExam ${tag} on 12/01/2031 09:00-11:00`);
  await page.getByTestId("find-events").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Events found in your text");
  const rows = dialog.getByTestId("finder-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: `Gym ${tag}` })).toContainText("Weekly");
  await expect(rows.filter({ hasText: `Exam ${tag}` })).toContainText("Once");
  // Untick the gym, add only the exam.
  await rows.filter({ hasText: `Gym ${tag}` }).getByRole("checkbox").uncheck();
  await expect(dialog.getByTestId("finder-add")).toHaveText(/Add 1 events/);
  await dialog.getByTestId("finder-add").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("doc-notice")).toContainText("1 events were added to your calendar.");

  // Finding again shows the exam as already in the calendar.
  await page.getByTestId("find-events").click();
  await expect(page.getByRole("dialog").getByTestId("finder-row").filter({ hasText: `Exam ${tag}` })).toContainText("Already in your calendar");
});
