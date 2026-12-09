import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { AXE_TAGS, apiPost, openScreen, setLang, uid } from "./helpers";

// No test here reaches the network. Feed addresses that would need a fetch are either refused by the
// backend before any connection (loopback / private IP literals, http) or stored without fetching
// (refresh=false, host under the reserved .invalid domain).

test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "runs on the desktop project");

async function axeClean(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

test("integrations: sources come from the API with status text and permissions; login sources cannot connect", async ({ page }) => {
  await openScreen(page, "/settings?section=connections", "Settings");
  const cards = page.getByTestId("source-card");
  await expect(cards.first()).toBeVisible();
  const ids = await cards.evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
  expect(ids).toEqual(expect.arrayContaining(["ics_feed", "url_page", "whatsapp_chat", "telegram_json", "audio_wav", "ocr", "google_calendar", "microsoft_outlook", "notion", "moodle"]));
  for (const id of ["google_calendar", "microsoft_outlook", "notion", "moodle"]) {
    const card = page.locator(`[data-testid="source-card"][data-id="${id}"]`);
    await expect(card.getByTestId("source-status")).toHaveText("Requires your login");
    await expect(card).toContainText("Requires your login — not connected yet");
    await expect(card.getByRole("button", { name: "Connect" })).toBeDisabled();
    await expect(card.getByText("Permissions")).toBeVisible();
  }
  await expect(page.locator('[data-testid="source-card"][data-id="google_calendar"]')).toContainText("calendar.readonly");
  const ocr = page.locator('[data-testid="source-card"][data-id="ocr"]');
  await expect(ocr.getByTestId("source-status")).toHaveText("Not available");
  await expect(page.locator('[data-testid="source-card"][data-id="url_page"]').getByTestId("source-status")).toHaveText("Ready");
  await expect(page.getByRole("main").getByText("Needs voice input enabled").first()).toBeVisible();
  await expect(page.getByText(/WhatsApp chat export \(\.txt\)/).first()).toBeVisible();
  await expect(page.getByText(/Telegram export \(\.json\)/).first()).toBeVisible();
});

test("integrations: feed form validation and refused addresses show friendly errors", async ({ page }) => {
  await openScreen(page, "/settings?section=connections", "Settings");
  const url = page.getByLabel("Feed address");
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByText("Enter an address that starts with https:// or webcal://.")).toBeVisible();
  await url.fill("http://example.com/cal.ics");
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByText("Enter an address that starts with https:// or webcal://.")).toBeVisible();
  // Valid shape, but a loopback address: the backend refuses it before any connection.
  await url.fill("https://127.0.0.1/private.ics");
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This address is not allowed" })).toBeVisible();
  await expect(page.getByTestId("feed-card")).toHaveCount(0);

  const web = page.getByLabel("Page address");
  await web.fill("http://example.com");
  await page.getByRole("button", { name: "Import page" }).click();
  await expect(page.getByText("Enter an address that starts with https://.")).toBeVisible();
  await web.fill("https://192.168.1.10/page");
  await page.getByRole("button", { name: "Import page" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This address is not allowed" })).toBeVisible();
});

test("integrations: list a stored feed (host and label only), pause, and unsubscribe with an explicit choice", async ({ page, request }) => {
  const label = `Synthetic ${uid()}`;
  const secret = `tok${uid()}`;
  await request.post(`/api/v1/integrations/feeds?refresh=false`, {
    data: { url: `https://calendar.example.invalid/${secret}/cal.ics`, label, interval_minutes: 60 },
    headers: { "X-Time-Manger-Client": "web" },
  }).then(async (r) => expect(r.ok(), await r.text()).toBeTruthy());
  await openScreen(page, "/settings?section=connections", "Settings");
  const card = page.getByTestId("feed-card").filter({ hasText: label });
  await expect(card).toBeVisible();
  await expect(card).toContainText("calendar.example.invalid");
  await expect(page.getByRole("main")).not.toContainText(secret);
  await expect(card.getByText("Active")).toBeVisible();

  await card.getByRole("button", { name: "Pause" }).click();
  await expect(card.getByText("Paused")).toBeVisible();
  await card.getByRole("button", { name: "Resume" }).click();
  await expect(card.getByText("Active")).toBeVisible();

  await card.getByRole("button", { name: "Unsubscribe" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio", { name: /Keep imported items/ })).toBeChecked();
  await dialog.getByRole("radio", { name: /Delete everything imported/ }).check();
  await expect(dialog.getByRole("button", { name: "Unsubscribe and delete imported items" })).toBeVisible();
  await axeClean(page);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toBeVisible();

  await card.getByRole("button", { name: "Unsubscribe" }).click();
  await page.getByRole("dialog").getByRole("radio", { name: /Delete everything imported/ }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Unsubscribe and delete imported items" }).click();
  await expect(page.getByTestId("feed-notice")).toContainText(`Unsubscribed from “${label}”. Removed`);
  await expect(page.getByTestId("feed-card").filter({ hasText: label })).toHaveCount(0);
});

test("integrations: a feed that cannot be read shows a mapped error and refresh result (no network)", async ({ page, request }) => {
  const label = `Offline ${uid()}`;
  await apiPost(request, "/integrations/feeds?refresh=false", { url: `https://calendar.example.invalid/${uid()}.ics`, label });
  await openScreen(page, "/settings?section=connections", "Settings");
  const card = page.getByTestId("feed-card").filter({ hasText: label });
  await card.getByRole("button", { name: "Refresh now" }).click();
  await expect(card.getByTestId("feed-result")).toBeVisible();
  await expect(card.getByTestId("feed-error")).toBeVisible();
  await expect(card.getByText("Error", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Unsubscribe" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Unsubscribe", exact: true }).click();
  await expect(page.getByTestId("feed-card").filter({ hasText: label })).toHaveCount(0);
});

test("integrations: Hebrew RTL layout, axe clean, no horizontal overflow", async ({ page, request }) => {
  const label = `RTL ${uid()}`;
  await apiPost(request, "/integrations/feeds?refresh=false", { url: `https://calendar.example.invalid/${uid()}.ics`, label });
  await openScreen(page, "/settings?section=connections", "Settings");
  await setLang(page, "he");
  await expect(page.getByTestId("feed-card").filter({ hasText: label })).toBeVisible();
  await expect(page.locator('[data-testid="source-card"][data-id="google_calendar"]').getByTestId("source-status")).toHaveText("דורש התחברות שלכם");
  await axeClean(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await page.getByTestId("feed-card").filter({ hasText: label }).getByRole("button", { name: "ביטול הרשמה" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "ביטול הרשמה", exact: true }).click();
  await expect(page.getByTestId("feed-card").filter({ hasText: label })).toHaveCount(0);
});

test("integrations: English page is axe clean", async ({ page }) => {
  await openScreen(page, "/settings?section=connections", "Settings");
  await expect(page.getByTestId("source-card").first()).toBeVisible();
  await axeClean(page);
});
