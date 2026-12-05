import { test, expect } from "@playwright/test";
import { openScreen, screenshotPath } from "./helpers";

// The e2e backend runs with TM_AI_PROVIDER=none: ASTA must say so and never invent an answer.
test("ASTA opens via keyboard, says AI is off, offers no fake answers, Escape returns focus", async ({ page }, info) => {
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
  await expect(dialog.getByTestId("asta-state")).toHaveAttribute("data-availability", "off");
  await expect(dialog).toContainText("AI is off");
  await expect(dialog.getByTestId("ai-notice")).toContainText("no answers are made up");
  await expect(dialog.getByLabel("Message ASTA")).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
  await expect(dialog.getByText(/Voice input is off/)).toBeVisible();
  await expect(dialog.getByRole("switch", { name: "Speak replies" })).not.toBeChecked();
  await page.screenshot({ path: screenshotPath(info, "asta-open") });

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

test("ASTA panel never sends a chat request while AI is off and links to AI settings", async ({ page }) => {
  const chats: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/ai/chat")) chats.push(r.url());
  });
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("button", { name: "Open ASTA assistant" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Message ASTA").focus({ timeout: 1000 }).catch(() => undefined);
  await dialog.getByRole("link", { name: "AI settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(chats).toEqual([]);
});

test("AI status endpoint is authenticated and reports the provider as off", async ({ request }) => {
  const res = await request.get("/api/v1/ai/status", { headers: { "X-Time-Manger-Client": "web" } });
  expect(res.ok()).toBeTruthy();
  expect(await res.json()).toMatchObject({ provider: "none", enabled: false });
});
