import type { CalendarItem } from "@time-manger/contracts";
import { earlyItems, isMovable, toFcEvents } from "./calendarModel";

const item = (over: Partial<CalendarItem>): CalendarItem => ({
  kind: "event",
  id: "1",
  title: "T",
  start_at: "2026-07-15T06:00:00Z",
  end_at: "2026-07-15T07:00:00Z",
  all_day: false,
  status: "scheduled",
  is_fixed: true,
  task_id: null,
  priority: null,
  category: null,
  category_id: null,
  category_color: null,
  category_icon: null,
  linked_total: 0,
  linked_done: 0,
  event_id: null,
  ...over,
});

describe("calendar model", () => {
  it("lets only work sessions and flexible timed events move", () => {
    expect(isMovable(item({ kind: "work_session", status: "planned" }))).toBe(true);
    expect(isMovable(item({ kind: "event", is_fixed: false }))).toBe(true);
    expect(isMovable(item({ kind: "event", is_fixed: true }))).toBe(false);
    expect(isMovable(item({ kind: "event", is_fixed: false, all_day: true }))).toBe(false);
    expect(isMovable(item({ kind: "deadline", is_fixed: false }))).toBe(false);
  });

  it("never marks a fixed event editable, even when dragging is on", () => {
    const [fixed, session] = toFcEvents([item({ is_fixed: true }), item({ kind: "work_session", id: "2", status: "planned" })], "UTC", true);
    expect(fixed?.editable).toBe(false);
    expect(session?.editable).toBe(true);
    expect(toFcEvents([item({ kind: "work_session" })], "UTC", false)[0]?.editable).toBe(false);
  });

  it("shifts events to wall-clock time of the preference zone", () => {
    const [e] = toFcEvents([item({})], "Asia/Jerusalem", false);
    expect(e?.start).toBe("2026-07-15T09:00:00");
    expect(e?.extendedProps.startIso).toBe("2026-07-15T06:00:00Z");
  });

  it("lists the items that start before 06:00 (the calendar runs 06:00–24:00)", () => {
    const early = earlyItems(
      [
        item({ id: "late", start_at: "2026-07-15T21:00:00Z", end_at: "2026-07-15T22:30:00Z" }),
        item({ id: "dawn", start_at: "2026-07-15T05:00:00Z", end_at: "2026-07-15T05:45:00Z" }),
        item({ id: "across", start_at: "2026-07-15T05:30:00Z", end_at: "2026-07-15T07:00:00Z" }),
        item({ id: "allday", start_at: "2026-07-15T00:00:00Z", end_at: "2026-07-16T00:00:00Z", all_day: true }),
      ],
      "UTC",
    );
    expect(early.map((i) => i.id)).toEqual(["dawn", "across"]);
    // in Jerusalem (UTC+3 in July) 05:00Z is 08:00: not early
    expect(earlyItems([item({ start_at: "2026-07-15T05:00:00Z", end_at: "2026-07-15T06:00:00Z" })], "Asia/Jerusalem")).toEqual([]);
  });
  it("keeps every occurrence of a repeating event (one id per occurrence)", () => {
    const evs = toFcEvents([item({ start_at: "2026-12-14T06:00:00Z", end_at: "2026-12-14T16:00:00Z" }), item({ start_at: "2026-12-21T06:00:00Z", end_at: "2026-12-21T16:00:00Z" })], "UTC", false);
    expect(new Set(evs.map((e) => e.id)).size).toBe(2);
    expect(evs.map((e) => e.extendedProps.rawId)).toEqual([evs[0]!.extendedProps.rawId, evs[0]!.extendedProps.rawId]);
  });
});
