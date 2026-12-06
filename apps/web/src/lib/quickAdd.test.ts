import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quickAdd";

const NOW = new Date("2026-07-15T10:00:00Z"); // a Wednesday

describe("parseQuickAdd", () => {
  it("keeps a plain title without a deadline", () => {
    expect(parseQuickAdd("  Read chapter 3 ", NOW, "UTC")).toEqual({ title: "Read chapter 3", deadline_at: null });
  });
  it("understands tomorrow and today", () => {
    expect(parseQuickAdd("Read chapter 3 tomorrow", NOW, "UTC")).toEqual({ title: "Read chapter 3", deadline_at: "2026-07-16T23:59:00.000Z" });
    expect(parseQuickAdd("today, call mom", NOW, "UTC").title).toBe("call mom");
    expect(parseQuickAdd("Pay rent today.", NOW, "UTC").deadline_at).toBe("2026-07-15T23:59:00.000Z");
  });
  it("understands weekdays as the next occurrence, never today", () => {
    expect(parseQuickAdd("Essay Friday", NOW, "UTC").deadline_at).toBe("2026-07-17T23:59:00.000Z");
    expect(parseQuickAdd("Essay wednesday", NOW, "UTC").deadline_at).toBe("2026-07-22T23:59:00.000Z");
  });
  it("uses the local day of the time zone", () => {
    // 22:30Z is already the next day (01:30) in Jerusalem (+03:00)
    const late = new Date("2026-07-15T22:30:00Z");
    expect(parseQuickAdd("Task tomorrow", late, "Asia/Jerusalem").deadline_at).toBe("2026-07-17T20:59:00.000Z");
  });
  it("understands Hebrew and Arabic day words", () => {
    expect(parseQuickAdd("לקרוא פרק מחר", NOW, "UTC")).toEqual({ title: "לקרוא פרק", deadline_at: "2026-07-16T23:59:00.000Z" });
    expect(parseQuickAdd("اقرأ الفصل غدا", NOW, "UTC").title).toBe("اقرأ الفصل");
  });
  it("does not turn a lone day word into an empty title", () => {
    expect(parseQuickAdd("tomorrow", NOW, "UTC")).toEqual({ title: "tomorrow", deadline_at: null });
  });
});
