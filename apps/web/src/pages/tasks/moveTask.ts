import { api, type TaskOut } from "@time-manger/contracts";
import { deadlineOnDay } from "../../lib/taskBoard";

/**
 * Give a task a deadline on another day (same clock time, or 23:59 when it had none). A missed task
 * whose new deadline is ahead goes back to To do.
 */
export async function moveTaskToDay(task: TaskOut, dayStart: Date, tz: string): Promise<void> {
  const deadline_at = deadlineOnDay(task, dayStart, tz);
  await api.tasks.update(task.id, { deadline_at });
  if (task.status === "missed" && Date.parse(deadline_at) > Date.now()) await api.tasks.transition(task.id, "pending");
}
