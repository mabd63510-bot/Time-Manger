import { statusMeta, taskStatuses } from "@time-manger/design-tokens";
import { statusToneClasses } from "@time-manger/ui";
import { actionKey, calendarStatusClass, TASK_ACTIONS, toStatusKey } from "./status";

describe("status to token class mapping", () => {
  it.each([
    ["pending", "tm-ev-pending", "bg-status-pending-soft text-status-pending"],
    ["in_progress", "tm-ev-in-progress", "bg-status-in-progress-soft text-status-in-progress"],
    ["completed", "tm-ev-completed", "bg-status-completed-soft text-status-completed"],
    ["missed", "tm-ev-missed", "bg-status-missed-soft text-status-missed"],
    ["canceled", "tm-ev-canceled", "bg-status-canceled-soft text-status-canceled"],
  ] as const)("%s maps to calendar class %s and badge tone", (status, cls, tone) => {
    expect(calendarStatusClass(status)).toBe(cls);
    expect(statusToneClasses[toStatusKey(status)]).toBe(tone);
  });

  it("maps calendar events ('scheduled') to the event style", () => {
    expect(calendarStatusClass("scheduled")).toBe("tm-ev-event");
    expect(statusToneClasses[toStatusKey("scheduled")]).toBe("bg-status-event-soft text-status-event");
  });

  it("treats the work-session status 'planned' as pending", () => {
    expect(toStatusKey("planned")).toBe("pending");
    expect(calendarStatusClass("planned")).toBe("tm-ev-pending");
  });

  it("every task status has a label key", () => {
    for (const s of taskStatuses) expect(statusMeta[toStatusKey(s)].labelKey).toBe(`status.${s}`);
  });
});

describe("task actions", () => {
  it("offers only transitions that the API table allows", () => {
    expect(TASK_ACTIONS.completed).toEqual(["pending"]);
    expect(TASK_ACTIONS.canceled).toEqual(["pending"]);
    expect(TASK_ACTIONS.pending).not.toContain("missed");
    for (const list of Object.values(TASK_ACTIONS)) expect(list).not.toContain("missed");
  });

  it("names reopen and restore", () => {
    expect(actionKey("completed", "pending")).toBe("tasks.action.reopen");
    expect(actionKey("canceled", "pending")).toBe("tasks.action.restore");
    expect(actionKey("pending", "in_progress")).toBe("tasks.action.start");
  });
});
