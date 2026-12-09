import AxeBuilder from "@axe-core/playwright";
import { test, expect, type Page } from "@playwright/test";
import { AXE_TAGS, apiGet, apiPatch, setLang } from "./helpers";

// First-run onboarding (Phase 14): starts from an empty browser, like a new install.
test.use({ storageState: { cookies: [], origins: [] } });
test.skip(({ viewport }) => (viewport?.width ?? 0) < 800, "the flow runs on the desktop project");

interface Saved {
  timezone: string;
  locale: string;
  week_start: string;
  work_start: string;
  work_end: string;
  work_days: number[];
}
let original: Saved;
let originalName: string;

test.beforeAll(async ({ request }) => {
  original = await apiGet<Saved>(request, "/preferences");
  originalName = (await apiGet<{ display_name: string }>(request, "/profile")).display_name;
});
test.afterAll(async ({ request }) => {
  await apiPatch(request, "/preferences", {
    timezone: original.timezone,
    locale: original.locale,
    week_start: original.week_start,
    work_start: original.work_start,
    work_end: original.work_end,
    work_days: original.work_days,
  });
  await apiPatch(request, "/profile", { display_name: originalName });
});

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(bad, JSON.stringify(bad, null, 2)).toEqual([]);
}

/** Records every browser permission request so the test can prove none happens before a click. */
async function spyPermissions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __asks: string[] };
    w.__asks = [];
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    Object.defineProperty(Notification, "requestPermission", {
      value: () => {
        w.__asks.push("notifications");
        return Promise.resolve("granted");
      },
    });
    navigator.mediaDevices.getUserMedia = () => {
      w.__asks.push("microphone");
      return Promise.resolve({ getTracks: () => [{ stop: () => undefined }] } as unknown as MediaStream);
    };
  });
}
const asks = (page: Page) => page.evaluate(() => (window as unknown as { __asks: string[] }).__asks);

test("a new install is sent to onboarding; the full flow in English", async ({ page, request }) => {
  await spyPermissions(page);
  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to Time Manger" })).toBeVisible();
  await axe(page);

  await page.getByRole("button", { name: "Start setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About you" })).toBeVisible();
  await page.getByLabel("Display name").fill("Sam Example");
  await page.getByLabel("Time zone").fill("Asia/Tokyo");
  await page.getByLabel("Week starts on").selectOption("sunday");
  await page.getByLabel("Work day starts").fill("08:00");
  await axe(page);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Language and theme" })).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "AI assistant" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /No AI/ })).toBeChecked();
  await page.getByRole("radio", { name: /Local AI with Ollama/ }).check();
  await expect(page.getByTestId("ob-hardware")).toContainText("CPU cores");
  await expect(page.getByTestId("ob-commands")).toContainText("ollama pull");
  await expect(page.getByText(/never downloads a model/)).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Permissions" })).toBeVisible();
  expect(await asks(page)).toEqual([]);
  await axe(page);
  await page.getByRole("button", { name: "Allow Notifications" }).click();
  await expect(page.getByTestId("ob-perm-notifications")).toContainText("Allowed");
  expect(await asks(page)).toEqual(["notifications"]);
  await page.getByRole("button", { name: "Continue" }).click();
  expect(await asks(page)).toEqual(["notifications"]);

  await expect(page.getByRole("heading", { level: 1, name: "You are ready" })).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "Open the dashboard" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

  // Saved through the API, and not shown again on the next visit.
  expect(await apiGet(request, "/preferences")).toMatchObject({ timezone: "Asia/Tokyo", week_start: "sunday", work_start: "08:00" });
  expect(await apiGet(request, "/profile")).toMatchObject({ display_name: "Sam Example" });
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
});

test("skip is remembered and setup can be re-opened from Settings", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole("button", { name: "Skip setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

  await page.goto("/settings?section=general");
  await page.getByRole("button", { name: "Run setup again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Welcome to Time Manger" })).toBeVisible();
});

test("progress is kept when the page is reloaded", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Start setup" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "About you" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Language and theme" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Language and theme" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Setup progress" }).locator("[aria-current=step]")).toContainText("Language and theme");
});

test("Hebrew (RTL) flow with microphone asked only on click and axe clean", async ({ page }) => {
  await spyPermissions(page);
  await page.goto("/onboarding");
  await setLang(page, "he");
  await expect(page.getByRole("heading", { level: 1, name: "ברוכים הבאים ל-Time Manger" })).toBeVisible();
  await axe(page);

  await page.getByRole("button", { name: "התחלת ההגדרה" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "קצת עליכם" })).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "המשך" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "שפה וערכת נושא" })).toBeVisible();
  await axe(page);
  await page.getByRole("button", { name: "המשך" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "עוזרת בינה מלאכותית" })).toBeVisible();
  await page.getByRole("radio", { name: /AI מקומי עם Ollama/ }).check();
  await expect(page.getByTestId("ob-hardware")).toBeVisible();
  await expect(page.getByTestId("ob-commands")).toHaveAttribute("dir", "ltr");
  await axe(page);
  await page.getByRole("button", { name: "המשך" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "הרשאות" })).toBeVisible();
  expect(await asks(page)).toEqual([]);
  await axe(page);
  await page.getByRole("button", { name: "אישור: מיקרופון" }).click();
  await expect(page.getByTestId("ob-perm-microphone")).toContainText("מאושר");
  expect(await asks(page)).toEqual(["microphone"]);
  await page.getByRole("button", { name: "המשך" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "אתם מוכנים" })).toBeVisible();
  await axe(page);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

test("keyboard: the whole first step is reachable by Tab and Enter", async ({ page }) => {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Start setup" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "About you" })).toBeFocused();
});
