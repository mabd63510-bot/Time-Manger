import { api, type CalendarItem } from "@time-manger/contracts";
import { useEffect, useState } from "react";
import { onDataChanged } from "../data/events";
import { EVENT_THEME_CHANGED, applyEventTheme, eventThemeEnabled, nextChange, themeNumber } from "../lib/eventTheme";

const REFRESH_MS = 5 * 60_000;

/**
 * Keeps the whole app (wallpaper glow, selected menu item, header, buttons, ASTA button) in the category
 * color of the event happening now (styles.css `data-event-theme`). Reads a small window of the calendar,
 * again every few minutes, when data changes, when the window comes back, and exactly when the current
 * event ends or the next one starts.
 */
export function useEventTheme(): void {
  const [enabled, setEnabled] = useState(eventThemeEnabled);
  const [items, setItems] = useState<readonly CalendarItem[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const on = () => setEnabled(eventThemeEnabled());
    window.addEventListener(EVENT_THEME_CHANGED, on);
    return () => window.removeEventListener(EVENT_THEME_CHANGED, on);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => {
      const now = Date.now();
      api
        .calendar(new Date(now - 36 * 3600_000).toISOString(), new Date(now + 36 * 3600_000).toISOString())
        .then((r) => live && setItems(r.items))
        .catch(() => undefined); // keep the last color; the next refresh tries again
    };
    load();
    const id = window.setInterval(load, REFRESH_MS);
    const off = onDataChanged(load);
    const vis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("tm:calendar-changed", load);
    return () => {
      live = false;
      window.clearInterval(id);
      off();
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("tm:calendar-changed", load);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      applyEventTheme(null, null);
      return;
    }
    if (!items) return; // until the first answer, the color cached at start-up stays (no flash)
    const now = Date.now();
    const until = nextChange(items, now);
    applyEventTheme(themeNumber(items, now), until);
    if (until === null) return;
    const ms = until - now + 500;
    if (ms > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => setTick((x) => x + 1), ms);
    return () => window.clearTimeout(id);
  }, [enabled, items, tick]);
}

/** Tell the theme that events changed here (created, edited, canceled), so it re-reads right away. */
export function notifyCalendarChanged(): void {
  window.dispatchEvent(new Event("tm:calendar-changed"));
}
