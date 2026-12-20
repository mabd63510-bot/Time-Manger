import type { SessionOut, TaskOut } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { buildDayBoard, columnOf, dayBounds, deadlineOnDay, dropStatus, isEndOfDay, type DayBounds } from "./taskBoard";
import { isoToLocalInput, localInputToIso } from "./tz";

const TZ = "Asia/Jerusalem";
const base: TaskOut = {
  id: "x",
  kind: "task",
  title: "x",
  description: "",
  priority: "medium",
  category: null,
  category_id: null,
  status: "pending",
  deadline_at: null,
  estimated_minutes: null,
  recurrence_rule: null,
  recurrence_parent_id: null,
  parent_task_id: null,
  completed_at: null,
  canceled_at: null,
  timezone: null,
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
  event_id: null,
  event_occurrence_start: null,
  event: null,
  event_reminder_minutes: null,
};
const task = (p: Partial<TaskOut>): TaskOut => ({ ...base, title: p.id ?? "x", ...p });
const local = (v: string) => localInputToIso(v, TZ)!;
const session = (taskId: string, start: string, end: string, p: Partial<SessionOut> = {}): SessionOut => ({
  id: `s-${taskId}-${start}`,
  task_id: taskId,
  start_at: local(start),
  end_at: local(end),
  status: "planned",
  created_at: base.created_at,
  updated_at: base.updated_at,
  ...p,
});

/** Day `date` (YYYY-MM-DD) in Jerusalem, seen at local time `nowLocal`. */
function day(date: string, nowLocal = "2026-12-13T09:40"): DayBounds {
  const now = new Date(local(nowLocal));
  const today = dayBounds(now, 0, TZ);
  const start = new Date(local(`${date}T00:00`));
  const offset = Math.round((start.getTime() - today.start.getTime()) / 86_400_000);
  return dayBounds(now, offset, TZ);
}
const ids = (xs: TaskOut[]) => xs.map((x) => x.id);
const shownOn = (b: ReturnType<typeof buildDayBoard>) => [...b.todo, ...b.in_progress, ...b.done, ...b.closed, ...b.overdue, ...b.undated].map((x) => x.id);

describe("task board day rule", () => {
  // Due 14 Dec at 00:30 (still 13 Dec in UTC), 10:00 and 23:59 (a date-only deadline) in Jerusalem.
  const due14 = [
    task({ id: "early", deadline_at: local("2026-12-14T00:30") }),
    task({ id: "mid", deadline_at: local("2026-12-14T10:00") }),
    task({ id: "late", deadline_at: local("2026-12-14T23:59") }),
  ];

  it("shows a task only on its deadline day in the owner's time zone", () => {
    expect(ids(buildDayBoard(due14, [], day("2026-12-14")).todo)).toEqual(["early", "mid", "late"]);
    expect(shownOn(buildDayBoard(due14, [], day("2026-12-13")))).toEqual([]);
    expect(shownOn(buildDayBoard(due14, [], day("2026-12-15")))).toEqual([]);
  });

  it("also shows a task on each day it has a work session, with that session", () => {
    const s = session("mid", "2026-12-15T16:00", "2026-12-15T17:30");
    const b15 = buildDayBoard(due14, [s], day("2026-12-15"));
    expect(ids(b15.todo)).toEqual(["mid"]);
    expect(b15.sessions.get("mid")?.id).toBe(s.id);
    expect(ids(buildDayBoard(due14, [s], day("2026-12-14")).todo)).toEqual(["early", "mid", "late"]);
    // A canceled session does not count.
    expect(shownOn(buildDayBoard(due14, [{ ...s, status: "canceled" }], day("2026-12-15")))).toEqual([]);
  });

  it("orders a day by session start or deadline time", () => {
    const tasks = [task({ id: "b", deadline_at: local("2026-12-14T18:00") }), task({ id: "a", deadline_at: local("2026-12-20T12:00") })];
    const b = buildDayBoard(tasks, [session("a", "2026-12-14T10:00", "2026-12-14T11:30")], day("2026-12-14"));
    expect(ids(b.todo)).toEqual(["a", "b"]);
  });

  it("shows overdue and undated tasks on today only", () => {
    const tasks = [
      task({ id: "over-open", status: "in_progress", deadline_at: local("2026-12-11T14:00") }),
      task({ id: "over-missed", status: "missed", deadline_at: local("2026-12-12T09:00") }),
      task({ id: "nodate" }),
      task({ id: "nodate-started", status: "in_progress" }),
    ];
    const today = buildDayBoard(tasks, [], day("2026-12-13"));
    expect(ids(today.overdue)).toEqual(["over-missed", "over-open"]); // most recently overdue first
    expect(ids(today.undated)).toEqual(["nodate"]);
    expect(ids(today.in_progress)).toEqual(["nodate-started"]);
    expect(shownOn(buildDayBoard(tasks, [], day("2026-12-14")))).toEqual([]);
    // On its own deadline day a missed task sits in the folded "canceled or missed" line.
    expect(ids(buildDayBoard(tasks, [], day("2026-12-12")).closed)).toEqual(["over-missed"]);
  });

  it("keeps a started task on today's In progress until it is finished", () => {
    const t = task({ id: "started", status: "in_progress", deadline_at: local("2026-12-18T12:00") });
    expect(ids(buildDayBoard([t], [], day("2026-12-13")).in_progress)).toEqual(["started"]);
    expect(ids(buildDayBoard([t], [], day("2026-12-18")).in_progress)).toEqual(["started"]);
    expect(shownOn(buildDayBoard([t], [], day("2026-12-15")))).toEqual([]);
  });

  it("lists done and canceled tasks on the day they finished", () => {
    const tasks = [
      task({ id: "done-today", status: "completed", completed_at: local("2026-12-13T07:55") }),
      task({ id: "done-before", status: "completed", completed_at: local("2026-12-12T20:00") }),
      task({ id: "canceled-today", status: "canceled", canceled_at: local("2026-12-13T08:00") }),
    ];
    const b = buildDayBoard(tasks, [], day("2026-12-13"));
    expect(ids(b.done)).toEqual(["done-today"]);
    expect(ids(b.closed)).toEqual(["canceled-today"]);
    expect(ids(buildDayBoard(tasks, [], day("2026-12-12")).done)).toEqual(["done-before"]);
  });

  it("keeps a day's tasks on a clock-change day (Israel summer time, 27 Mar 2026)", () => {
    const tasks = [
      task({ id: "a", deadline_at: local("2026-03-27T00:30") }),
      task({ id: "b", deadline_at: local("2026-03-27T23:59") }),
      task({ id: "c", deadline_at: local("2026-03-28T00:30") }),
    ];
    const d = day("2026-03-27", "2026-03-20T09:00");
    expect(d.end.getTime() - d.start.getTime()).toBe(23 * 3_600_000);
    expect(ids(buildDayBoard(tasks, [], d).todo)).toEqual(["a", "b"]);
  });
});

describe("task board helpers", () => {
  it("moves a deadline to another day keeping its clock time, or to the end of that day", () => {
    const to = new Date(local("2026-12-15T00:00"));
    expect(isoToLocalInput(deadlineOnDay({ deadline_at: local("2026-12-14T10:30") }, to, TZ), TZ)).toBe("2026-12-15T10:30");
    const undated = deadlineOnDay({ deadline_at: null }, to, TZ);
    expect(isoToLocalInput(undated, TZ)).toBe("2026-12-15T23:59");
    expect(isEndOfDay(undated, TZ)).toBe(true);
    expect(isEndOfDay(local("2026-12-15T23:00"), TZ)).toBe(false);
  });

  it("maps a drop on a column to the new status", () => {
    expect(dropStatus({ status: "pending" }, "done")).toBe("completed");
    expect(dropStatus({ status: "pending" }, "in_progress")).toBe("in_progress");
    expect(dropStatus({ status: "completed" }, "todo")).toBe("pending");
    expect(dropStatus({ status: "in_progress" }, "in_progress")).toBeNull();
  });

  it("folds canceled and missed tasks away from the columns", () => {
    expect(columnOf({ status: "missed" })).toBe("closed");
    expect(columnOf({ status: "canceled" })).toBe("closed");
    expect(columnOf({ status: "in_progress" })).toBe("in_progress");
    expect(columnOf({ status: "completed" })).toBe("done");
  });
});
