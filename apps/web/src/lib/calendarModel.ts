import type { CalendarItem, PreferencesOut, SessionStatus } from "@time-manger/contracts";
import { instantToWall, toFloating } from "./tz";

export type ItemKind = CalendarItem["kind"];

/** An item can be dragged/resized only if it is a work session or a flexible (non-fixed) timed event. */
export function isMovable(item: Pick<CalendarItem, "kind" | "is_fixed" | "all_day"> & { status?: string }): boolean {
  if (item.status === "canceled") return false;
  if (item.kind === "work_session") return true;
  return item.kind === "event" && !item.is_fixed && !item.all_day;
}

/** Work-session transitions offered in the UI (mirrors backend/API.md; the API stays the authority). */
export const SESSION_ACTIONS: Record<SessionStatus, readonly SessionStatus[]> = {
  planned: ["in_progress", "completed", "canceled"],
  in_progress: ["planned", "completed", "canceled"],
  completed: ["planned"],
  canceled: ["planned"],
  missed: ["completed", "canceled", "planned"],
};

export interface FcEventInput {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  editable: boolean;
  extendedProps: {
    kind: ItemKind;
    rawId: string;
    status: string;
    isFixed: boolean;
    taskId: string | null;
    startIso: string;
    endIso: string;
    /** Events: linked tasks of this occurrence ("Get ready" checklist) and how many are done. */
    linkedTotal: number;
    linkedDone: number;
    /** Category (tinted blocks): id, color token and icon; null when the item has none. */
    categoryId: string | null;
    categoryColor: string | null;
    categoryIcon: string | null;
  };
}

/** Calendar items -> FullCalendar events shifted to wall-clock time of `tz` (calendar runs in UTC mode). */
export function toFcEvents(items: readonly CalendarItem[], tz: string, editable: boolean): FcEventInput[] {
  return items.map((i) => ({
    id: `${i.kind}:${i.id}`,
    title: i.title,
    start: toFloating(instantToWall(i.start_at, tz)),
    end: toFloating(instantToWall(i.end_at, tz)),
    allDay: i.all_day,
    editable: editable && isMovable(i),
    extendedProps: {
      kind: i.kind,
      rawId: i.id,
      status: i.status,
      isFixed: i.is_fixed,
      taskId: i.task_id,
      startIso: i.start_at,
      endIso: i.end_at,
      linkedTotal: i.linked_total ?? 0,
      linkedDone: i.linked_done ?? 0,
      categoryId: i.category_id ?? null,
      categoryColor: i.category_color ?? null,
      categoryIcon: i.category_icon ?? null,
    },
  }));
}

const hourOf = (hhmm: string) => Number(hhmm.slice(0, 2)) + Number(hhmm.slice(3, 5)) / 60;

/**
 * Visible hour range: work hours plus one hour of margin, widened so every timed item is visible.
 * Returns whole hours as FullCalendar time strings.
 */
export function slotRange(
  items: readonly CalendarItem[],
  tz: string,
  prefs: Pick<PreferencesOut, "work_start" | "work_end"> | null,
): { min: string; max: string } {
  let min = Math.max(0, Math.floor(hourOf(prefs?.work_start ?? "08:00")) - 1);
  let max = Math.min(24, Math.ceil(hourOf(prefs?.work_end ?? "20:00")) + 1);
  for (const i of items) {
    if (i.all_day) continue;
    const s = instantToWall(i.start_at, tz);
    const e = instantToWall(i.end_at, tz);
    const sameDay = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth() && s.getUTCDate() === e.getUTCDate();
    min = Math.min(min, s.getUTCHours());
    max = Math.max(max, sameDay ? Math.ceil(e.getUTCHours() + e.getUTCMinutes() / 60) : 24);
  }
  const f = (h: number) => `${String(h).padStart(2, "0")}:00:00`;
  return { min: f(min), max: f(Math.max(min + 1, Math.min(24, max))) };
}
