import { expect, type Page, type TestInfo } from "@playwright/test";
import path from "node:path";

export const screens = [
  { slug: "dashboard", path: "/", heading: "Dashboard" },
  { slug: "calendar", path: "/calendar", heading: "Calendar" },
  { slug: "tasks", path: "/tasks", heading: "Tasks" },
  { slug: "inbox", path: "/inbox", heading: "AI Inbox" },
  { slug: "notes", path: "/notes", heading: "Notes" },
  { slug: "documents", path: "/documents", heading: "Documents" },
  { slug: "integrations", path: "/integrations", heading: "Integrations" },
  { slug: "analytics", path: "/analytics", heading: "Analytics" },
  { slug: "memory", path: "/memory", heading: "Personal memory" },
  { slug: "settings", path: "/settings", heading: "Settings" },
] as const;

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

export function screenshotPath(info: TestInfo, name: string): string {
  return path.join(import.meta.dirname, "..", "screenshots", `${info.project.name}-${name}.png`);
}

export async function openScreen(page: Page, route: string, heading: string): Promise<void> {
  await page.goto(route);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
