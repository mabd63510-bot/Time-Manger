import type { CalendarItem } from "@time-manger/contracts";
import { isMovable, slotRange, toFcEvents } from "./calendarModel";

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

  it("widens the visible hours to include early and late items", () => {
    const prefs = { work_start: "09:00", work_end: "17:00" };
    expect(slotRange([], "UTC", prefs)).toEqual({ min: "08:00:00", max: "18:00:00" });
    const wide = slotRange(
      [item({ start_at: "2026-07-15T05:30:00Z", end_at: "2026-07-15T06:00:00Z" }), item({ start_at: "2026-07-15T21:00:00Z", end_at: "2026-07-15T22:30:00Z" })],
      "UTC",
      prefs,
    );
    expect(wide).toEqual({ min: "05:00:00", max: "23:00:00" });
  });
});
