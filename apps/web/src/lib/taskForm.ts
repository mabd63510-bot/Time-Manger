import type { Priority, TaskCreate, TaskKind, TaskOut } from "@time-manger/contracts";
import { linkPayload, type LinkedEvent } from "./eventLink";
import { addDays, instantToWall, isoToLocalInput, localInputToIso, startOfDay, toLocalInput } from "./tz";

export type DeadlineChip = "today" | "tomorrow" | "nextWeek";

/** datetime-local value (end of the day, 23:59, in `tz`) for a deadline chip. Next week = seven days from today. */
export function deadlineChipValue(chip: DeadlineChip, now: Date, tz: string): string {
  const days = chip === "today" ? 0 : chip === "tomorrow" ? 1 : 7;
  const day = instantToWall(addDays(startOfDay(now, tz), days, tz), tz);
  return toLocalInput(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 23, 59)));
}

export type RecurrencePreset = "none" | "daily" | "weekly" | "monthly" | "custom";

export interface TaskFormValues {
  title: string;
  description: string;
  kind: TaskKind;
  priority: Priority;
  /** Legacy free-text label; kept only for tasks that have no category record. */
  category: string;
  /** Category record id; empty = none. */
  categoryId: string;
  /** datetime-local value in the preferences time zone; empty = no deadline. */
  deadline: string;
  /** Text from the input; empty = no estimate. */
  estimatedMinutes: string;
  recurrence: RecurrencePreset;
  customRule: string;
  /** The event (occurrence) this task gets you ready for; null = not linked. */
  event: LinkedEvent | null;
  /** Remind before the linked event if the task isn't done, this many minutes before it. */
  eventRemind: boolean;
  eventRemindMinutes: number;
}

export type FormErrors = Partial<Record<"title" | "description" | "category" | "deadline" | "estimatedMinutes" | "recurrence" | "customRule", string>>;

export const emptyTaskForm: TaskFormValues = {
  title: "",
  description: "",
  kind: "task",
  priority: "medium",
  category: "",
  categoryId: "",
  deadline: "",
  estimatedMinutes: "",
  recurrence: "none",
  customRule: "",
  event: null,
  eventRemind: true,
  eventRemindMinutes: 1440,
};

const PRESET_RULES = { daily: "FREQ=DAILY", weekly: "FREQ=WEEKLY", monthly: "FREQ=MONTHLY" } as const;
const FREQS = new Set(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]);

/** RRULE string for a preset, or the (trimmed) custom text. Null means "no recurrence". */
export function buildRrule(preset: RecurrencePreset, custom = ""): string | null {
  if (preset === "none") return null;
  if (preset === "custom") {
    const c = custom.trim().replace(/^RRULE:/i, "");
    return c || null;
  }
  return PRESET_RULES[preset];
}

/** Which preset an existing rule corresponds to (anything else is "custom"). */
export function detectPreset(rule: string | null | undefined): { preset: RecurrencePreset; custom: string } {
  if (!rule) return { preset: "none", custom: "" };
  const norm = rule.trim().replace(/^RRULE:/i, "").toUpperCase();
  for (const [preset, r] of Object.entries(PRESET_RULES)) {
    if (norm === r) return { preset: preset as RecurrencePreset, custom: "" };
  }
  return { preset: "custom", custom: rule.trim().replace(/^RRULE:/i, "") };
}

/**
 * Cheap client-side check for fast feedback. Returns an i18n key suffix or null when plausible.
 * The backend remains the authority (invalid_recurrence / 422 is shown too).
 */
export function checkRruleSyntax(rule: string): "rruleEmpty" | "rruleFreq" | "rruleCount" | "rruleSyntax" | null {
  const text = rule.trim().replace(/^RRULE:/i, "");
  if (!text) return "rruleEmpty";
  const parts = text.split(";");
  const map = new Map<string, string>();
  for (const p of parts) {
    const m = /^([A-Za-z]+)=(.+)$/.exec(p);
    if (!m) return "rruleSyntax";
    map.set(m[1]!.toUpperCase(), m[2]!);
  }
  const freq = map.get("FREQ");
  if (!freq || !FREQS.has(freq.toUpperCase())) return "rruleFreq";
  if (map.has("COUNT")) return "rruleCount";
  return null;
}

export function validateTaskForm(v: TaskFormValues): FormErrors {
  const errors: FormErrors = {};
  const title = v.title.trim();
  if (!title) errors.title = "tasks.form.errTitleRequired";
  else if (title.length > 200) errors.title = "tasks.form.errTitleLong";
  if (v.description.length > 10_000) errors.description = "tasks.form.errDescriptionLong";
  if (v.category.trim().length > 64) errors.category = "tasks.form.errCategoryLong";
  if (v.estimatedMinutes.trim() !== "") {
    const n = Number(v.estimatedMinutes);
    if (!Number.isInteger(n) || n < 1 || n > 43_200) errors.estimatedMinutes = "tasks.form.errEstimate";
  }
  if (v.deadline.trim() !== "" && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v.deadline)) {
    errors.deadline = "tasks.form.errDeadline";
  }
  if (v.recurrence === "custom") {
    const problem = checkRruleSyntax(v.customRule);
    if (problem) errors.customRule = `tasks.form.${problem}`;
  }
  if (v.recurrence !== "none" && v.deadline.trim() === "") errors.recurrence = "tasks.form.errRecurrenceNeedsDeadline";
  return errors;
}

/** Payload for create (all fields) built from a validated form. Null fields clear values on PATCH. */
export function buildTaskPayload(v: TaskFormValues, tz: string): TaskCreate & { category_id: string | null; category?: string | null; deadline_at: string | null; estimated_minutes: number | null; recurrence_rule: string | null; event_id: string | null; event_occurrence_start: string | null; event_reminder_minutes: number | null } {
  const category = v.category.trim();
  const est = v.estimatedMinutes.trim();
  return {
    title: v.title.trim(),
    description: v.description,
    kind: v.kind,
    priority: v.priority,
    category_id: v.categoryId || null,
    // A task without a category record keeps its legacy label; one with a record gets the name mirrored by the API.
    ...(v.categoryId ? {} : { category: category || null }),
    deadline_at: v.deadline.trim() ? localInputToIso(v.deadline, tz) : null,
    estimated_minutes: est ? Number(est) : null,
    recurrence_rule: buildRrule(v.recurrence, v.customRule),
    ...linkPayload(v.event),
    event_reminder_minutes: v.event && v.eventRemind ? v.eventRemindMinutes : null,
  };
}

export function taskToForm(task: TaskOut, tz: string): TaskFormValues {
  const { preset, custom } = detectPreset(task.recurrence_rule);
  return {
    title: task.title,
    description: task.description,
    kind: task.kind,
    priority: task.priority,
    category: task.category_id ? "" : (task.category ?? ""),
    categoryId: task.category_id ?? "",
    deadline: task.deadline_at ? isoToLocalInput(task.deadline_at, tz) : "",
    estimatedMinutes: task.estimated_minutes ? String(task.estimated_minutes) : "",
    recurrence: preset,
    customRule: custom,
    event: task.event
      ? {
          id: task.event.id,
          title: task.event.title,
          start_at: task.event.start_at,
          end_at: task.event.end_at,
          all_day: task.event.all_day,
          is_recurring: task.event.is_recurring,
          category_id: task.event.category_id,
          status: task.event.status,
        }
      : null,
    eventRemind: task.event_reminder_minutes != null,
    eventRemindMinutes: task.event_reminder_minutes ?? 1440,
  };
}
