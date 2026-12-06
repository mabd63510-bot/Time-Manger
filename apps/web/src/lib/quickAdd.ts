import { addDays, instantToWall, startOfDay, wallToInstant } from "./tz";

export interface QuickAdd {
  title: string;
  /** End of the named local day (23:59) as an ISO instant, or null when no day was named. */
  deadline_at: string | null;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const TODAY = ["today", "היום", "اليوم"];
const TOMORROW = ["tomorrow", "מחר", "غدا", "غداً"];

/**
 * Understands a day word anywhere in the text ("today", "tomorrow", an English weekday, or the
 * Hebrew and Arabic words for today and tomorrow). The word is removed from the title. A weekday
 * means its next occurrence (never today). No AI, no network: plain word matching.
 */
export function parseQuickAdd(text: string, now: Date, tz: string): QuickAdd {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wall = instantToWall(now, tz);
  let offset: number | null = null;
  let at = -1;
  words.forEach((w, i) => {
    if (offset !== null) return;
    const k = w.toLowerCase().replace(/[.,!?;:]+$/u, "");
    if (TODAY.includes(k)) offset = 0;
    else if (TOMORROW.includes(k)) offset = 1;
    else if (WEEKDAYS.includes(k)) offset = ((WEEKDAYS.indexOf(k) - wall.getUTCDay() + 6) % 7) + 1;
    if (offset !== null) at = i;
  });
  const rest = words.filter((_, i) => i !== at).join(" ");
  if (offset === null || rest === "") return { title: text.trim(), deadline_at: null };
  const day = addDays(startOfDay(now, tz), offset, tz);
  const w = instantToWall(day, tz);
  const deadline = wallToInstant(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(), 23, 59), tz);
  return { title: rest, deadline_at: deadline.toISOString() };
}
