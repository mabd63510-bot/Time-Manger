import type { TaskOut } from "@time-manger/contracts";

export type BoardColumn = "todo" | "done" | "canceled";
export const BOARD_COLUMNS: readonly BoardColumn[] = ["todo", "done", "canceled"];

/** Which column a task belongs to. A task that was not done by its deadline ("missed") is shown as canceled. */
export function columnOf(task: Pick<TaskOut, "status">): BoardColumn {
  if (task.status === "completed") return "done";
  if (task.status === "canceled" || task.status === "missed") return "canceled";
  return "todo";
}

/** The moment a finished task left "To do": done = completed_at, canceled = canceled_at, missed = its deadline. */
export function finishedAt(task: Pick<TaskOut, "status" | "completed_at" | "canceled_at" | "deadline_at" | "updated_at">): string {
  if (task.status === "completed") return task.completed_at ?? task.updated_at;
  if (task.status === "missed") return task.deadline_at ?? task.updated_at;
  return task.canceled_at ?? task.updated_at;
}

/**
 * A daily board. "To do" holds every open task (sorted by deadline, undated last). "Done" and
 * "Canceled" hold only what finished on the chosen day, so each day starts clean; a task left
 * undone after its deadline day appears under "Canceled" on that day.
 */
export function buildBoard<T extends TaskOut>(tasks: T[], dayStart: Date, dayEnd: Date): Record<BoardColumn, T[]> {
  const from = dayStart.getTime();
  const to = dayEnd.getTime();
  const board: Record<BoardColumn, T[]> = { todo: [], done: [], canceled: [] };
  for (const task of tasks) {
    const col = columnOf(task);
    if (col === "todo") {
      board.todo.push(task);
      continue;
    }
    const at = Date.parse(finishedAt(task));
    if (at >= from && at < to) board[col].push(task);
  }
  board.todo.sort((a, b) => (a.deadline_at ?? "9999").localeCompare(b.deadline_at ?? "9999"));
  for (const col of ["done", "canceled"] as const) board[col].sort((a, b) => finishedAt(b).localeCompare(finishedAt(a)));
  return board;
}

/** The status a task gets when it is dropped on a column (null = it is already there). */
export function dropStatus(task: Pick<TaskOut, "status">, col: BoardColumn): "pending" | "completed" | "canceled" | null {
  if (columnOf(task) === col) return null;
  return col === "todo" ? "pending" : col === "done" ? "completed" : "canceled";
}
