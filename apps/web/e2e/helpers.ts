import { expect, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import path from "node:path";

export const screens = [
  { slug: "dashboard", path: "/", heading: "Home" },
  { slug: "calendar", path: "/calendar", heading: "Calendar" },
  { slug: "tasks", path: "/tasks", heading: "Tasks" },
  { slug: "settings", path: "/settings", heading: "Settings" },
] as const;

export const LANGS = [
  { code: "en", button: "English", dir: "ltr" },
  { code: "he", button: "עברית", dir: "rtl" },
  { code: "ar", button: "العربية", dir: "rtl" },
] as const;

/** Switch the UI language with the header switch and wait for lang/dir to change. */
export async function setLang(page: Page, code: (typeof LANGS)[number]["code"]): Promise<void> {
  const l = LANGS.find((x) => x.code === code)!;
  await page.getByRole("banner").getByRole("button", { name: l.button }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", l.code);
  await expect(page.locator("html")).toHaveAttribute("dir", l.dir);
}

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

export function screenshotPath(info: TestInfo, name: string): string {
  return path.join(import.meta.dirname, "..", "screenshots", `${info.project.name}-${name}.png`);
}

export async function openScreen(page: Page, route: string, heading: string): Promise<void> {
  await page.goto(route);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // The page-enter animation moves the page for ~0.35s; wait so clicks land on settled elements.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
}

// ---- data helpers: talk to the API through the dev proxy (it injects the token) -------------
const CLIENT = { "X-Time-Manger-Client": "web" };

export const uid = (): string => Math.random().toString(36).slice(2, 8);

export async function apiPost<T = Record<string, unknown>>(request: APIRequestContext, p: string, data: unknown): Promise<T> {
  const res = await request.post(`/api/v1${p}`, { data, headers: CLIENT });
  expect(res.ok(), `${p}: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

export async function apiGet<T = Record<string, unknown>>(request: APIRequestContext, p: string): Promise<T> {
  const res = await request.get(`/api/v1${p}`, { headers: CLIENT });
  expect(res.ok(), `${p}: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

export async function apiPatch<T = Record<string, unknown>>(request: APIRequestContext, p: string, data: unknown): Promise<T> {
  const res = await request.patch(`/api/v1${p}`, { data, headers: CLIENT });
  expect(res.ok(), `${p}: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

/** "YYYY-MM-DDTHH:mm" in the given IANA zone (value for datetime-local inputs). */
export function localInput(iso: string | Date, tz: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(d).replace(" ", "T");
}

/** Today at the given UTC hour (an ISO string with Z); handy for events inside the visible week. */
export function todayAtUtc(hour: number, minute = 0): Date {
  const d = new Date();
  d.setUTCHours(hour, minute, 0, 0);
  return d;
}

export interface Prefs {
  timezone: string;
  week_start: string;
  default_slot_minutes: number;
}

export async function getPrefs(request: APIRequestContext): Promise<Prefs> {
  return apiGet<Prefs>(request, "/preferences");
}

/** Computed background color of a Tailwind token class (e.g. "bg-status-pending-soft"). */
export async function tokenBackground(page: Page, cls: string): Promise<string> {
  return page.evaluate((c) => {
    const probe = document.createElement("span");
    probe.className = c;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  }, cls);
}

export const desktopOnly = (info: TestInfo): boolean => info.project.name !== "desktop";

/** Select an <option> by (partial) visible text; Playwright's `label` match is exact only. */
export async function selectByText(select: import("@playwright/test").Locator, text: string): Promise<void> {
  const value = await select.locator("option", { hasText: text }).first().getAttribute("value");
  expect(value, `option containing "${text}"`).toBeTruthy();
  await select.selectOption(value!);
}

/** After an upload the app looks for events in the file; close the review screen if it opened. */
export async function closeEventFinder(page: Page): Promise<void> {
  await expect(page.getByTestId("finder-looking")).toHaveCount(0, { timeout: 30_000 });
  const dialog = page.getByRole("dialog").filter({ has: page.getByTestId("finder-add") });
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
}
