import type { EventOccurrence } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import {
  checklistOrder,
  choiceForDeadline,
  choiceOf,
  deadlineBefore,
  deadlineFor,
  fromOccurrence,
  groupByDay,
  linkDefaults,
  linkPayload,
  linkedToOccurrence,
  offsetOf,
  parseChoice,
  progress,
  searchOccurrences,
  type LinkedEvent,
} from "./eventLink";
import { buildTaskPayload, emptyTaskForm } from "./taskForm";

const occ = (p: Partial<EventOccurrence>): EventOccurrence => ({
  event_id: "e1",
  title: "Team meeting",
  start_at: "2026-12-14T08:00:00Z",
  end_at: "2026-12-14T09:00:00Z",
  all_day: false,
  is_fixed: true,
  is_recurring: false,
  location: null,
  category: null,
  category_id: null,
  linked_total: 0,
  linked_done: 0,
  ...p,
});

const ev: LinkedEvent = fromOccurrence(occ({ category_id: "c-work" }));

describe("event link helpers", () => {
  it("counts the deadline back from the event start", () => {
    expect(deadlineBefore("2026-12-14T08:00:00Z", 60)).toBe("2026-12-14T07:00:00.000Z");
    expect(offsetOf("2026-12-14T08:00:00Z", "2026-12-13T08:00:00Z")).toBe(1440);
    expect(offsetOf("2026-12-14T08:00:00Z", "2026-12-14T07:47:00Z")).toBeNull();
    expect(offsetOf("2026-12-14T08:00:00Z", null)).toBeNull();
  });

  it("links a single event by id and a repeating one by occurrence", () => {
    expect(linkPayload(ev)).toEqual({ event_id: "e1", event_occurrence_start: null });
    const weekly = fromOccurrence(occ({ is_recurring: true, start_at: "2026-12-21T08:00:00Z" }));
    expect(linkPayload(weekly)).toEqual({ event_id: "e1", event_occurrence_start: "2026-12-21T08:00:00Z" });
    expect(linkPayload(null)).toEqual({ event_id: null, event_occurrence_start: null });
  });

  it("matches tasks to the occurrence like the backend", () => {
    const series = "2026-12-14T08:00:00Z";
    const t = (event_occurrence_start: string | null, event_id = "e1") => ({ event_id, event_occurrence_start });
    expect(linkedToOccurrence(t(null), "e1", "2026-12-14T08:00:00Z", false, series)).toBe(true);
    expect(linkedToOccurrence(t(null, "e2"), "e1", "2026-12-14T08:00:00Z", false, series)).toBe(false);
    expect(linkedToOccurrence(t("2026-12-21T08:00:00+00:00"), "e1", "2026-12-21T08:00:00Z", true, series)).toBe(true);
    expect(linkedToOccurrence(t("2026-12-21T08:00:00Z"), "e1", "2026-12-14T08:00:00Z", true, series)).toBe(false);
    expect(linkedToOccurrence(t(null), "e1", series, true, series)).toBe(true); // no occurrence: the first
    expect(linkedToOccurrence(t(null), "e1", "2026-12-21T08:00:00Z", true, series)).toBe(false);
  });

  it("shows progress without canceled tasks, open ones first", () => {
    const tasks = [
      { status: "completed" as const, deadline_at: null, title: "b" },
      { status: "canceled" as const, deadline_at: null, title: "c" },
      { status: "pending" as const, deadline_at: "2026-12-14T07:00:00Z", title: "a" },
    ];
    expect(progress(tasks)).toEqual({ done: 1, total: 2 });
    expect(checklistOrder(tasks).map((x) => x.title)).toEqual(["a", "b", "c"]);
  });

  it("applies the link settings only where the task has nothing", () => {
    const prefs = { link_deadline_before_event: true, link_deadline_anchor: "start" as const, link_deadline_minutes: 60, link_remind: true, link_remind_minutes: 1440, link_take_category: true };
    expect(linkDefaults(prefs, ev)).toEqual({ deadline_at: "2026-12-14T07:00:00.000Z", category_id: "c-work", event_reminder_minutes: 1440 });
    // the default: due when the event ends (a linked task is done during the event)
    expect(linkDefaults({ ...prefs, link_deadline_anchor: "end", link_deadline_minutes: 0 }, ev).deadline_at).toBe(new Date(ev.end_at).toISOString());
    expect(linkDefaults(prefs, ev, { deadline: true, category: true })).toEqual({ event_reminder_minutes: 1440 });
    expect(linkDefaults({ ...prefs, link_deadline_before_event: false, link_remind: false, link_take_category: false }, ev)).toEqual({});
  });

  it("turns deadline choices into deadlines and back", () => {
    const e = { start_at: "2026-12-14T08:00:00Z", end_at: "2026-12-14T09:30:00Z" };
    expect(choiceOf("end", 0)).toBe("end");
    expect(choiceOf("start", 60)).toBe("start-60");
    expect(parseChoice("start-1440")).toEqual({ anchor: "start", minutes: 1440 });
    expect(deadlineFor(e, "end")).toBe("2026-12-14T09:30:00.000Z");
    expect(deadlineFor(e, "start-60")).toBe("2026-12-14T07:00:00.000Z");
    expect(choiceForDeadline(e, "2026-12-14T09:30:00Z")).toBe("end");
    expect(choiceForDeadline(e, "2026-12-13T08:00:00Z")).toBe("start-1440");
    expect(choiceForDeadline(e, "2026-12-14T09:00:00Z")).toBeNull();
  });

  it("searches and groups occurrences by day", () => {
    const list = [occ({ title: "Dentist", start_at: "2026-12-15T07:00:00Z" }), occ({}), occ({ title: "Team lunch", start_at: "2026-12-14T10:00:00Z" })];
    expect(searchOccurrences(list, "team").map((o) => o.title)).toEqual(["Team meeting", "Team lunch"]);
    expect(groupByDay(list, "Asia/Jerusalem").map((g) => [g.day, g.items.length])).toEqual([
      ["2026-12-14", 2],
      ["2026-12-15", 1],
    ]);
  });

  it("puts the link and the reminder in the task payload", () => {
    const p = buildTaskPayload({ ...emptyTaskForm, title: "Slides", event: ev, eventRemind: true, eventRemindMinutes: 60 }, "UTC");
    expect(p).toMatchObject({ event_id: "e1", event_occurrence_start: null, event_reminder_minutes: 60 });
    const none = buildTaskPayload({ ...emptyTaskForm, title: "Slides" }, "UTC");
    expect(none).toMatchObject({ event_id: null, event_reminder_minutes: null });
  });
});
