import type { EventOccurrence, PreferencesOut, TaskOut, TaskStatus } from "@time-manger/contracts";
import { instantToWall } from "./tz";

/** Minutes offered for "deadline before the event" and "remind me before the event". */
export const DEADLINE_OPTIONS = [0, 15, 60, 180, 1440, 2880] as const;
export const REMIND_OPTIONS = [15, 60, 180, 1440, 2880, 10080] as const;

/** The event occurrence a task is linked to, as the task dialog shows it. */
export interface LinkedEvent {
  id: string;
  title: string;
  start_at: string;
  end_at: string;
  all_day: boolean;
  is_recurring: boolean;
  category_id: string | null;
  status?: string;
}

export const OPEN_STATUSES: readonly TaskStatus[] = ["pending", "in_progress", "missed"];
export const isOpen = (s: TaskStatus) => OPEN_STATUSES.includes(s);

/**
 * When a linked task is due. A linked task is meant to be done during the event, so the default is
 * "when the event ends"; "before it starts" is for prep work. Stored as an anchor plus minutes.
 */
export const DEADLINE_CHOICES = ["end", "start-0", "start-15", "start-60", "start-180", "start-1440", "start-2880"] as const;
export type DeadlineChoice = (typeof DEADLINE_CHOICES)[number];
export type DeadlineAnchor = "start" | "end";

export function choiceOf(anchor: DeadlineAnchor, minutes: number): string {
  return anchor === "end" && minutes === 0 ? "end" : `${anchor}-${minutes}`;
}

export function parseChoice(choice: string): { anchor: DeadlineAnchor; minutes: number } {
  if (choice === "end") return { anchor: "end", minutes: 0 };
  const [anchor, m] = choice.split("-");
  return { anchor: anchor === "end" ? "end" : "start", minutes: Number(m) || 0 };
}

/** ISO deadline for a choice: the event's end or start, minus the minutes. */
export function deadlineFor(ev: Pick<LinkedEvent, "start_at" | "end_at">, choice: string): string {
  const { anchor, minutes } = parseChoice(choice);
  return deadlineBefore(anchor === "end" ? ev.end_at : ev.start_at, minutes);
}

/** Which offered choice (if any) a deadline is for this event. */
export function choiceForDeadline(ev: Pick<LinkedEvent, "start_at" | "end_at">, deadlineIso: string | null | undefined): DeadlineChoice | null {
  if (!deadlineIso) return null;
  if (Date.parse(deadlineIso) === Date.parse(ev.end_at)) return "end";
  const m = offsetOf(ev.start_at, deadlineIso);
  return m === null ? null : (`start-${m}` as DeadlineChoice);
}

/** ISO instant `minutes` before the event starts. */
export function deadlineBefore(startIso: string, minutes: number): string {
  return new Date(Date.parse(startIso) - minutes * 60_000).toISOString();
}

/** Which offered option (if any) a deadline is, counted back from the event start. */
export function offsetOf(startIso: string, deadlineIso: string | null | undefined): number | null {
  if (!deadlineIso) return null;
  const m = Math.round((Date.parse(startIso) - Date.parse(deadlineIso)) / 60_000);
  return (DEADLINE_OPTIONS as readonly number[]).includes(m) ? m : null;
}

export function fromOccurrence(o: EventOccurrence): LinkedEvent {
  return {
    id: o.event_id,
    title: o.title,
    start_at: o.start_at,
    end_at: o.end_at,
    all_day: o.all_day,
    is_recurring: o.is_recurring,
    category_id: o.category_id ?? null,
  };
}

/** The API payload fields that link (or unlink) a task. */
export function linkPayload(ev: LinkedEvent | null): { event_id: string | null; event_occurrence_start: string | null } {
  if (!ev) return { event_id: null, event_occurrence_start: null };
  return { event_id: ev.id, event_occurrence_start: ev.is_recurring ? ev.start_at : null };
}

/** Same instant? (The API and the browser may spell one differently, e.g. "Z" vs "+00:00".) */
const same = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/**
 * Is the task linked to this occurrence? Mirrors the backend: a single event matches by id;
 * a repeating one by its occurrence start, and a link without one counts for the first.
 */
export function linkedToOccurrence(
  task: Pick<TaskOut, "event_id" | "event_occurrence_start">,
  eventId: string,
  occurrenceStart: string,
  recurring: boolean,
  seriesStart: string,
): boolean {
  if (task.event_id !== eventId) return false;
  if (!recurring) return true;
  if (!task.event_occurrence_start) return same(occurrenceStart, seriesStart);
  return same(task.event_occurrence_start, occurrenceStart);
}

/** Checklist progress: canceled tasks don't count. */
export function progress(tasks: readonly Pick<TaskOut, "status">[]): { done: number; total: number } {
  const counted = tasks.filter((t) => t.status !== "canceled");
  return { done: counted.filter((t) => t.status === "completed").length, total: counted.length };
}

/** Checklist order: open tasks by deadline first, then done, then canceled. */
export function checklistOrder<T extends Pick<TaskOut, "status" | "deadline_at" | "title">>(tasks: readonly T[]): T[] {
  const rank = (s: TaskStatus) => (s === "completed" ? 1 : s === "canceled" ? 2 : 0);
  return [...tasks].sort(
    (a, b) =>
      rank(a.status) - rank(b.status) ||
      (a.deadline_at ?? "9999").localeCompare(b.deadline_at ?? "9999") ||
      a.title.localeCompare(b.title),
  );
}

/** Occurrences whose title or location matches every word of the query (case-insensitive). */
export function searchOccurrences(list: readonly EventOccurrence[], query: string): EventOccurrence[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...list];
  return list.filter((o) => {
    const text = `${o.title} ${o.location ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Occurrences grouped by their day in `tz` ("YYYY-MM-DD" keys, in time order). */
export function groupByDay(list: readonly EventOccurrence[], tz: string): { day: string; items: EventOccurrence[] }[] {
  const groups = new Map<string, EventOccurrence[]>();
  for (const o of [...list].sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))) {
    const day = instantToWall(o.start_at, tz).toISOString().slice(0, 10);
    groups.set(day, [...(groups.get(day) ?? []), o]);
  }
  return [...groups.entries()].map(([day, items]) => ({ day, items }));
}

type LinkPrefs = Pick<
  PreferencesOut,
  "link_deadline_before_event" | "link_deadline_anchor" | "link_deadline_minutes" | "link_remind" | "link_remind_minutes" | "link_take_category"
>;

/** What a newly linked task gets from the user's link settings (only for fields it doesn't have yet). */
export function linkDefaults(
  prefs: LinkPrefs | null | undefined,
  ev: LinkedEvent,
  has: { deadline?: boolean; category?: boolean } = {},
): { deadline_at?: string; category_id?: string; event_reminder_minutes?: number } {
  const p = prefs ?? DEFAULT_LINK_PREFS;
  const out: { deadline_at?: string; category_id?: string; event_reminder_minutes?: number } = {};
  if (p.link_deadline_before_event && !has.deadline) out.deadline_at = deadlineFor(ev, choiceOf(p.link_deadline_anchor, p.link_deadline_minutes));
  if (p.link_take_category && !has.category && ev.category_id) out.category_id = ev.category_id;
  if (p.link_remind) out.event_reminder_minutes = p.link_remind_minutes;
  return out;
}

export const DEFAULT_LINK_PREFS: LinkPrefs = {
  link_deadline_before_event: true,
  link_deadline_anchor: "end",
  link_deadline_minutes: 0,
  link_remind: true,
  link_remind_minutes: 1440,
  link_take_category: true,
};
