import { test, expect } from "@playwright/test";
import { openScreen, screens } from "./helpers";

// G-04 / T-TR-01: the ASTA button keeps its physical bottom-right position in every language.
test("ASTA button sits at the physical bottom-right in en, he and ar", async ({ page }) => {
  await openScreen(page, "/", "Dashboard");
  const button = page.locator("aside > button").first();
  const viewport = page.viewportSize()!;
  const boxes: { x: number; y: number }[] = [];
  for (const lang of ["English", "עברית", "العربية"]) {
    await page.getByRole("banner").getByRole("button", { name: lang }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", { English: "en", עברית: "he", العربية: "ar" }[lang]!);
    const box = (await button.boundingBox())!;
    expect(box.x + box.width / 2, `${lang}: horizontally in the right half`).toBeGreaterThan(viewport.width / 2);
    const rightInset = viewport.width - (box.x + box.width);
    const bottomInset = viewport.height - (box.y + box.height);
    expect(rightInset, `${lang}: inset from right edge`).toBeGreaterThanOrEqual(8);
    expect(rightInset).toBeLessThanOrEqual(32);
    expect(bottomInset, `${lang}: inset from bottom edge`).toBeGreaterThanOrEqual(8);
    expect(bottomInset).toBeLessThanOrEqual(100); // above the mobile bottom navigation
    boxes.push({ x: box.x, y: box.y });
  }
  expect(boxes[1]).toEqual(boxes[0]);
  expect(boxes[2]).toEqual(boxes[0]);
});

// T-TR-02: on every route the button opens the panel.
for (const s of screens) {
  test(`ASTA button opens the panel on ${s.path}`, async ({ page }) => {
    await openScreen(page, s.path, s.heading);
    const button = page.getByRole("button", { name: "Open ASTA assistant" });
    await button.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Not connected");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
  });
}

// G-25: the full-screen mobile panel is a real modal; the desktop side panel is not.
test("mobile panel is modal: aria-modal, focus trap, Escape, focus returns", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "full-screen panel is mobile only");
  await openScreen(page, "/tasks", "Tasks");
  const button = page.getByRole("button", { name: "Open ASTA assistant" });
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Tab ${i + 1} stays inside`).toBe(true);
  }
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Shift+Tab ${i + 1} stays inside`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});

test("desktop side panel stays non-modal", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "side panel is desktop only");
  await openScreen(page, "/", "Dashboard");
  await page.getByRole("button", { name: "Open ASTA assistant" }).click();
  await expect(page.getByRole("dialog")).toHaveAttribute("aria-modal", "false");
});
