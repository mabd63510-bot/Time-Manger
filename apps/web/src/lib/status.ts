import { statusMeta, type StatusKey } from "@time-manger/design-tokens";
import type { CalendarItem, SessionStatus, TaskStatus } from "@time-manger/contracts";

/**
 * Map any API status (task, work session, calendar item) to a design-token status key.
 * Work sessions use "planned"; the design system calls that state "pending".
 */
export function toStatusKey(status: TaskStatus | SessionStatus | CalendarItem["status"]): StatusKey {
  switch (status) {
    case "planned":
    case "pending":
      return "pending";
    case "in_progress":
    case "completed":
    case "missed":
    case "canceled":
      return status;
    default:
      return "event"; // "scheduled" (events) and anything unknown render as a plain event
  }
}

/** i18n label for an API status: sessions say "Planned" (not "Pending"), events say "Event". */
export function statusLabelKey(status: TaskStatus | SessionStatus | CalendarItem["status"]): string {
  return status === "planned" ? "status.planned" : statusMeta[toStatusKey(status)].labelKey;
}

/** CSS class used on FullCalendar items; styles live in styles.css and use status tokens only. */
export function calendarStatusClass(status: TaskStatus | SessionStatus | CalendarItem["status"]): string {
  return `tm-ev-${statusMeta[toStatusKey(status)].cssKey}`;
}

/** Task transitions offered per status (mirrors backend/API.md; the API stays the authority). */
export const TASK_ACTIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  pending: ["in_progress", "completed", "canceled"],
  in_progress: ["completed", "pending", "canceled"],
  completed: ["pending"],
  canceled: ["pending"],
  missed: ["completed", "canceled", "pending"],
};

/** i18n key for the button that performs `from -> to`. */
export function actionKey(from: TaskStatus, to: TaskStatus): string {
  if (to === "in_progress") return "tasks.action.start";
  if (to === "completed") return "tasks.action.complete";
  if (to === "canceled") return "tasks.action.cancel";
  if (from === "completed") return "tasks.action.reopen";
  if (from === "canceled") return "tasks.action.restore";
  return "tasks.action.pause";
}
