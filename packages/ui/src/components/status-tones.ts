import type { StatusKey } from "@time-manger/design-tokens";

/** Static class names so Tailwind can see them. Semantic status tokens only. */
export const statusToneClasses: Record<StatusKey, string> = {
  completed: "bg-status-completed-soft text-status-completed",
  pending: "bg-status-pending-soft text-status-pending",
  in_progress: "bg-status-in-progress-soft text-status-in-progress",
  missed: "bg-status-missed-soft text-status-missed",
  canceled: "bg-status-canceled-soft text-status-canceled",
  event: "bg-status-event-soft text-status-event",
};
