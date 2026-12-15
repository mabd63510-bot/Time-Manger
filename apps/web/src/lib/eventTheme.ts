import type { CalendarItem } from "@time-manger/contracts";
import { categoryNumber } from "./categoryStyle";

/**
 * App color from the event happening now (owner, 2026-12-15: "when i have a event and its conected to a
 * catagories i want the hole app color to change like the catagorie color").
 * Rules: a timed, not canceled event with start <= now < end; when several overlap, the one that started
 * last wins; that event's category color themes the app; no event or no category keeps the calm blue.
 */
export function currentEvent(items: readonly CalendarItem[], now: number): CalendarItem | null {
  let best: CalendarItem | null = null;
  for (const i of items) {
    if (i.kind !== "event" || i.all_day || i.status === "canceled") continue;
    if (!(Date.parse(i.start_at) <= now && now < Date.parse(i.end_at))) continue;
    if (!best || Date.parse(i.start_at) > Date.parse(best.start_at)) best = i;
  }
  return best;
}

/** The next moment the current event can change: an end of a running event or a start of a later one. */
export function nextChange(items: readonly CalendarItem[], now: number): number | null {
  let t: number | null = null;
  for (const i of items) {
    if (i.kind !== "event" || i.all_day || i.status === "canceled") continue;
    for (const x of [Date.parse(i.start_at), Date.parse(i.end_at)]) if (x > now && (t === null || x < t)) t = x;
  }
  return t;
}

/** The category number (1–8) that themes the app now, or null for the calm blue. */
export function themeNumber(items: readonly CalendarItem[], now: number): number | null {
  return categoryNumber(currentEvent(items, now)?.category_color ?? null);
}

// ---- the Settings switch and a small cache so a reload starts in the right color (no blue flash) ----
const ENABLED_KEY = "tm-event-theme";
const CACHE_KEY = "tm-event-theme-cache";
export const EVENT_THEME_CHANGED = "tm:event-theme-setting";

export function eventThemeEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setEventThemeEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(ENABLED_KEY);
    else window.localStorage.setItem(ENABLED_KEY, "off");
  } catch {
    /* storage unavailable: the switch only lasts for this visit */
  }
  window.dispatchEvent(new Event(EVENT_THEME_CHANGED));
}

/** Put the color on the page (and remember it until `until`, the next change). */
export function applyEventTheme(n: number | null, until: number | null): void {
  const root = document.documentElement;
  if (n) root.dataset["eventTheme"] = String(n);
  else delete root.dataset["eventTheme"];
  try {
    if (n && until) window.localStorage.setItem(CACHE_KEY, JSON.stringify({ n, until }));
    else window.localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/** At start-up, before the first paint: the color remembered from the last visit, if still current. */
export function applyCachedEventTheme(now = Date.now()): void {
  try {
    if (!eventThemeEnabled()) return;
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const { n, until } = JSON.parse(raw) as { n: number; until: number };
    if (Number.isInteger(n) && n >= 1 && n <= 8 && until > now) document.documentElement.dataset["eventTheme"] = String(n);
  } catch {
    /* ignore */
  }
}
