import type { CalendarItem } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { currentEvent, nextChange, themeNumber } from "./eventTheme";

const ev = (id: string, start: string, end: string, over: Partial<CalendarItem> = {}): CalendarItem =>
  ({ kind: "event", id, title: id, start_at: `2026-12-15T${start}:00Z`, end_at: `2026-12-15T${end}:00Z`, all_day: false, status: "scheduled", is_fixed: true, task_id: null, priority: null, category_id: "c", category_color: "category-3", category_icon: "tag", ...over }) as CalendarItem;
const at = (hhmm: string) => Date.parse(`2026-12-15T${hhmm}:00Z`);

describe("app color from the event happening now", () => {
  it("uses the event happening now, and the one that started last when they overlap", () => {
    const items = [ev("long", "08:00", "18:00", { category_color: "category-1" }), ev("meeting", "10:00", "11:00", { category_color: "category-7" })];
    expect(currentEvent(items, at("09:00"))?.id).toBe("long");
    expect(themeNumber(items, at("10:30"))).toBe(7);
    expect(themeNumber(items, at("11:00"))).toBe(1); // the end is not inside
    expect(themeNumber(items, at("19:00"))).toBeNull();
  });

  it("keeps the calm blue with no category, for canceled and all-day events, and for tasks", () => {
    expect(themeNumber([ev("a", "08:00", "10:00", { category_color: null, category_id: null })], at("09:00"))).toBeNull();
    expect(themeNumber([ev("a", "08:00", "10:00", { status: "canceled" })], at("09:00"))).toBeNull();
    expect(themeNumber([ev("a", "00:00", "23:59", { all_day: true })], at("09:00"))).toBeNull();
    expect(themeNumber([ev("a", "08:00", "10:00", { kind: "work_session" })], at("09:00"))).toBeNull();
  });

  it("knows when to look again (the next start or end)", () => {
    const items = [ev("a", "08:00", "10:00"), ev("b", "12:00", "13:00")];
    expect(nextChange(items, at("09:00"))).toBe(at("10:00"));
    expect(nextChange(items, at("10:00"))).toBe(at("12:00"));
    expect(nextChange(items, at("14:00"))).toBeNull();
  });
});
