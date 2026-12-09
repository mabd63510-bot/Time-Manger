import type { TaskOut } from "@time-manger/contracts";
import { describe, expect, it } from "vitest";
import { buildBoard, columnOf, dropStatus } from "./taskBoard";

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
};
const task = (p: Partial<TaskOut>): TaskOut => ({ ...base, ...p });

describe("task board", () => {
  it("maps a drop on a column to the new status", () => {
    expect(dropStatus({ status: "pending" }, "done")).toBe("completed");
    expect(dropStatus({ status: "missed" }, "todo")).toBe("pending");
    expect(dropStatus({ status: "completed" }, "canceled")).toBe("canceled");
    expect(dropStatus({ status: "missed" }, "canceled")).toBeNull();
  });

  it("puts missed tasks with the canceled ones", () => {
    expect(columnOf({ status: "missed" })).toBe("canceled");
    expect(columnOf({ status: "in_progress" })).toBe("todo");
    expect(columnOf({ status: "completed" })).toBe("done");
  });

  it("keeps every open task in To do and only the chosen day's finished tasks in the other columns", () => {
    const day = new Date("2026-12-06T00:00:00Z");
    const next = new Date("2026-12-07T00:00:00Z");
    const b = buildBoard(
      [
        task({ id: "open-late", deadline_at: "2026-12-20T10:00:00Z" }),
        task({ id: "open-undated" }),
        task({ id: "open-soon", status: "in_progress", deadline_at: "2026-12-06T10:00:00Z" }),
        task({ id: "done-today", status: "completed", completed_at: "2026-12-06T09:00:00Z" }),
        task({ id: "done-yesterday", status: "completed", completed_at: "2026-12-05T09:00:00Z" }),
        task({ id: "canceled-today", status: "canceled", canceled_at: "2026-12-06T12:00:00Z" }),
        task({ id: "missed-today", status: "missed", deadline_at: "2026-12-06T20:59:00Z" }),
        task({ id: "missed-before", status: "missed", deadline_at: "2026-12-04T20:59:00Z" }),
      ],
      day,
      next,
    );
    expect(b.todo.map((x) => x.id)).toEqual(["open-soon", "open-late", "open-undated"]);
    expect(b.done.map((x) => x.id)).toEqual(["done-today"]);
    expect(b.canceled.map((x) => x.id)).toEqual(["missed-today", "canceled-today"]);
  });
});
