import {
  buildRrule,
  buildTaskPayload,
  deadlineChipValue,
  checkRruleSyntax,
  detectPreset,
  emptyTaskForm,
  validateTaskForm,
  type TaskFormValues,
} from "./taskForm";

const ok: TaskFormValues = { ...emptyTaskForm, title: "Read chapter 3" };

describe("task form validation", () => {
  it("accepts a title-only form", () => {
    expect(validateTaskForm(ok)).toEqual({});
  });

  it("requires a title and limits its length", () => {
    expect(validateTaskForm({ ...ok, title: "   " }).title).toBe("tasks.form.errTitleRequired");
    expect(validateTaskForm({ ...ok, title: "x".repeat(201) }).title).toBe("tasks.form.errTitleLong");
  });

  it("validates the estimate as a whole number of minutes", () => {
    expect(validateTaskForm({ ...ok, estimatedMinutes: "0" }).estimatedMinutes).toBeDefined();
    expect(validateTaskForm({ ...ok, estimatedMinutes: "1.5" }).estimatedMinutes).toBeDefined();
    expect(validateTaskForm({ ...ok, estimatedMinutes: "abc" }).estimatedMinutes).toBeDefined();
    expect(validateTaskForm({ ...ok, estimatedMinutes: "45" }).estimatedMinutes).toBeUndefined();
  });

  it("requires a deadline for recurring tasks", () => {
    expect(validateTaskForm({ ...ok, recurrence: "weekly" }).recurrence).toBe("tasks.form.errRecurrenceNeedsDeadline");
    expect(validateTaskForm({ ...ok, recurrence: "weekly", deadline: "2026-05-01T10:00" })).toEqual({});
  });

  it("flags invalid custom rules", () => {
    const base = { ...ok, recurrence: "custom" as const, deadline: "2026-05-01T10:00" };
    expect(validateTaskForm({ ...base, customRule: "" }).customRule).toBe("tasks.form.rruleEmpty");
    expect(validateTaskForm({ ...base, customRule: "FREQ=HOURLY" }).customRule).toBe("tasks.form.rruleFreq");
    expect(validateTaskForm({ ...base, customRule: "FREQ=DAILY;COUNT=3" }).customRule).toBe("tasks.form.rruleCount");
    expect(validateTaskForm({ ...base, customRule: "nonsense" }).customRule).toBe("tasks.form.rruleSyntax");
    expect(validateTaskForm({ ...base, customRule: "FREQ=WEEKLY;BYDAY=MO,WE" }).customRule).toBeUndefined();
  });
});

describe("RRULE presets", () => {
  it("builds the preset rules", () => {
    expect(buildRrule("none")).toBeNull();
    expect(buildRrule("daily")).toBe("FREQ=DAILY");
    expect(buildRrule("weekly")).toBe("FREQ=WEEKLY");
    expect(buildRrule("monthly")).toBe("FREQ=MONTHLY");
  });

  it("passes a custom rule through, trimmed and without the RRULE: prefix", () => {
    expect(buildRrule("custom", "  RRULE:FREQ=WEEKLY;BYDAY=MO ")).toBe("FREQ=WEEKLY;BYDAY=MO");
    expect(buildRrule("custom", "  ")).toBeNull();
  });

  it("detects presets from stored rules", () => {
    expect(detectPreset(null)).toEqual({ preset: "none", custom: "" });
    expect(detectPreset("FREQ=DAILY").preset).toBe("daily");
    expect(detectPreset("freq=monthly").preset).toBe("monthly");
    expect(detectPreset("FREQ=WEEKLY;BYDAY=MO")).toEqual({ preset: "custom", custom: "FREQ=WEEKLY;BYDAY=MO" });
  });

  it("checks syntax", () => {
    expect(checkRruleSyntax("FREQ=YEARLY;UNTIL=20271231T000000Z")).toBeNull();
  });
});

describe("payload", () => {
  it("converts the deadline in the preference time zone to UTC and nulls empty fields", () => {
    const p = buildTaskPayload(
      { ...ok, deadline: "2026-07-15T09:30", estimatedMinutes: "90", recurrence: "weekly", category: " study " },
      "Asia/Jerusalem",
    );
    expect(p).toMatchObject({
      title: "Read chapter 3",
      deadline_at: "2026-07-15T06:30:00.000Z",
      estimated_minutes: 90,
      recurrence_rule: "FREQ=WEEKLY",
      category: "study",
    });
    const empty = buildTaskPayload(ok, "UTC");
    expect(empty).toMatchObject({ deadline_at: null, estimated_minutes: null, recurrence_rule: null, category: null });
  });

  it("sends the category id and does not send the legacy label when a category is chosen", () => {
    const p = buildTaskPayload({ ...ok, categoryId: "c-1", category: "leftover" }, "UTC");
    expect(p.category_id).toBe("c-1");
    expect("category" in p).toBe(false);
    const none = buildTaskPayload({ ...ok, categoryId: "" }, "UTC");
    expect(none.category_id).toBeNull();
  });
});

describe("deadlineChipValue", () => {
  const now = new Date("2026-07-15T10:00:00Z"); // a Wednesday
  it("ends the chosen day at 23:59 in the time zone", () => {
    expect(deadlineChipValue("today", now, "UTC")).toBe("2026-07-15T23:59");
    expect(deadlineChipValue("tomorrow", now, "UTC")).toBe("2026-07-16T23:59");
    expect(deadlineChipValue("nextWeek", now, "UTC")).toBe("2026-07-22T23:59");
  });
  it("uses the local day, not the UTC day", () => {
    const late = new Date("2026-07-15T22:30:00Z"); // 01:30 on the 16th in Jerusalem
    expect(deadlineChipValue("today", late, "Asia/Jerusalem")).toBe("2026-07-16T23:59");
  });
});
