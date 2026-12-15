import type { CalendarItem, SessionStatus } from "@time-manger/contracts";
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
    // A repeating event sends every occurrence with the same id; FullCalendar keeps only one item per id,
    // so the occurrence start is part of the key (the real id stays in extendedProps.rawId).
    id: `${i.kind}:${i.id}:${i.start_at}`,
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

/** Day and week views always run 06:00–24:00 (owner, 2026-12-15; docs/design/decisions.md W-1). */
export const DAY_START_HOUR = 6;
export const SLOT_MIN = "06:00:00";
export const SLOT_MAX = "24:00:00";

/**
 * Timed items that start before 06:00 on their day: hidden (or cut at the top) in the day and week views,
 * so they are listed in the "Before 6:00" strip above the grid. Sorted by start.
 */
export function earlyItems(items: readonly CalendarItem[], tz: string, startHour = DAY_START_HOUR): CalendarItem[] {
  return items
    .filter((i) => {
      if (i.all_day) return false;
      const s = instantToWall(i.start_at, tz);
      return s.getUTCHours() < startHour;
    })
    .sort((x, y) => x.start_at.localeCompare(y.start_at));
}
