import { test, expect } from "@playwright/test";
import { openScreen, screenshotPath } from "./helpers";

test("ASTA opens via keyboard, shows Not connected, Escape returns focus", async ({ page }, info) => {
  await openScreen(page, "/", "Dashboard");
  const button = page.getByRole("button", { name: "Open ASTA assistant" });

  // Reach the button with the real Tab key.
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await button.evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);

  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Not connected");
  await expect(dialog.getByText("Voice not available — not connected")).toBeVisible();

  await dialog.getByLabel("Message ASTA").fill("Hello");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("log")).toContainText("ASTA is not connected to a local AI model yet");
  await page.screenshot({ path: screenshotPath(info, "asta-open") });

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

test("ASTA attachment button shows the not-processed notice and never uploads", async ({ page }) => {
  const uploads: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") uploads.push(r.url());
  });
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("button", { name: "Open ASTA assistant" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Attach a file" }).click();
  await (await chooser).setFiles({ name: "demo.txt", mimeType: "text/plain", buffer: Buffer.from("demo") });
  await expect(page.getByText(/Attachments are not processed yet/)).toBeVisible();
  expect(uploads).toEqual([]);
});
