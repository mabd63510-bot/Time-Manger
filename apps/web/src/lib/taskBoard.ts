import type { SessionOut, TaskOut, TaskStatus } from "@time-manger/contracts";
import { addDays, instantToWall, startOfDay, wallToInstant } from "./tz";

export type BoardColumn = "todo" | "in_progress" | "done";
export const BOARD_COLUMNS: readonly BoardColumn[] = ["todo", "in_progress", "done"];

type Times = Pick<TaskOut, "status" | "completed_at" | "canceled_at" | "deadline_at" | "updated_at">;

/** Which column a task belongs to. Canceled and missed tasks are not columns: they fold away under Done. */
export function columnOf(task: Pick<TaskOut, "status">): BoardColumn | "closed" {
  if (task.status === "completed") return "done";
  if (task.status === "in_progress") return "in_progress";
  if (task.status === "pending") return "todo";
  return "closed";
}

/** The moment a finished task left the board: done = completed_at, canceled = canceled_at, missed = its deadline. */
export function finishedAt(task: Times): string {
  if (task.status === "completed") return task.completed_at ?? task.updated_at;
  if (task.status === "missed") return task.deadline_at ?? task.updated_at;
  return task.canceled_at ?? task.updated_at;
}

export interface DayBounds {
  /** First instant of the day in the owner's time zone. */
  start: Date;
  /** First instant of the next day. */
  end: Date;
  /** Now; decides what is overdue. */
  now: Date;
  /** True for today: only today shows the Overdue and No date strips. */
  isToday: boolean;
}

export interface DayBoard<T> {
  todo: T[];
  in_progress: T[];
  done: T[];
  /** Canceled on this day, or missed with a deadline on this day (shown folded under Done). */
  closed: T[];
  /** Today only: open tasks past their deadline, and missed tasks. */
  overdue: T[];
  /** Today only: open tasks with no deadline and no work session today. */
  undated: T[];
  /** The first work session of each task on this day, by task id. */
  sessions: Map<string, SessionOut>;
}

const isOpen = (s: TaskStatus) => s === "pending" || s === "in_progress";
const inDay = (iso: string | null | undefined, from: number, to: number) => {
  if (!iso) return false;
  const at = Date.parse(iso);
  return at >= from && at < to;
};

/**
 * One day of the Tasks board.
 *
 * A task belongs to the day of its deadline (in the owner's time zone) and to each day it has a work
 * session. Today also lists what is overdue and what has no date, so nothing gets lost; other days show
 * only their own tasks. Done and the folded "canceled or missed" line are what finished on that day.
 * A task you have started stays on Today's In progress column until you finish it.
 */
export function buildDayBoard<T extends TaskOut>(tasks: T[], sessions: SessionOut[], day: DayBounds): DayBoard<T> {
  const from = day.start.getTime();
  const to = day.end.getTime();
  const now = day.now.getTime();

  const firstSession = new Map<string, SessionOut>();
  for (const s of sessions) {
    if (s.status === "canceled") continue;
    if (Date.parse(s.end_at) <= from || Date.parse(s.start_at) >= to) continue;
    const had = firstSession.get(s.task_id);
    if (!had || s.start_at < had.start_at) firstSession.set(s.task_id, s);
  }

  const board: DayBoard<T> = { todo: [], in_progress: [], done: [], closed: [], overdue: [], undated: [], sessions: firstSession };
  for (const task of tasks) {
    const dueToday = inDay(task.deadline_at, from, to);
    const onDay = dueToday || firstSession.has(task.id);
    const pastDue = !!task.deadline_at && Date.parse(task.deadline_at) < Math.min(now, from);

    if (task.status === "completed") {
      if (inDay(finishedAt(task), from, to)) board.done.push(task);
      continue;
    }
    if (task.status === "canceled") {
      if (inDay(finishedAt(task), from, to)) board.closed.push(task);
      continue;
    }
    if (task.status === "missed") {
      // Today: every missed task waits in Overdue for a decision. Other days: missed on its own deadline day.
      if (day.isToday) {
        if (task.deadline_at && Date.parse(task.deadline_at) < to) board.overdue.push(task);
      } else if (dueToday) board.closed.push(task);
      continue;
    }
    if (!isOpen(task.status)) continue;

    if (day.isToday && pastDue) {
      board.overdue.push(task);
      continue;
    }
    if (task.status === "in_progress") {
      if (onDay || (day.isToday && !pastDue)) board.in_progress.push(task);
      continue;
    }
    if (onDay) board.todo.push(task);
    else if (day.isToday && !task.deadline_at) board.undated.push(task);
  }

  const when = (x: T) => firstSession.get(x.id)?.start_at ?? (inDay(x.deadline_at, from, to) ? x.deadline_at! : "9999");
  const byWhen = (a: T, b: T) => when(a).localeCompare(when(b)) || a.title.localeCompare(b.title);
  board.todo.sort(byWhen);
  board.in_progress.sort(byWhen);
  // most recent first: the strips draw only the first few until "Show all"
  board.overdue.sort((a, b) => (b.deadline_at ?? "").localeCompare(a.deadline_at ?? ""));
  board.undated.sort((a, b) => b.created_at.localeCompare(a.created_at));
  board.done.sort((a, b) => finishedAt(b).localeCompare(finishedAt(a)));
  board.closed.sort((a, b) => finishedAt(b).localeCompare(finishedAt(a)));
  return board;
}

/** Day bounds `offset` days from today in `tz`. */
export function dayBounds(now: Date, offset: number, tz: string): DayBounds {
  const today = startOfDay(now, tz);
  const start = offset === 0 ? today : addDays(today, offset, tz);
  return { start, end: addDays(start, 1, tz), now, isToday: offset === 0 };
}

/**
 * The new deadline when a task moves to another day: the same clock time on that day, or the end of
 * the day (23:59, like a date-only deadline) when the task had none.
 */
export function deadlineOnDay(task: Pick<TaskOut, "deadline_at">, dayStart: Date, tz: string): string {
  const day = instantToWall(dayStart, tz);
  const old = task.deadline_at ? instantToWall(task.deadline_at, tz) : null;
  const h = old ? old.getUTCHours() : 23;
  const m = old ? old.getUTCMinutes() : 59;
  return wallToInstant(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m), tz).toISOString();
}

/** True when the deadline is 23:59 in `tz`, which is how a date-only deadline is stored. */
export function isEndOfDay(iso: string, tz: string): boolean {
  const w = instantToWall(iso, tz);
  return w.getUTCHours() === 23 && w.getUTCMinutes() === 59;
}

/** The status a task gets when it is dropped on a column (null = it is already there). */
export function dropStatus(task: Pick<TaskOut, "status">, col: BoardColumn): "pending" | "in_progress" | "completed" | null {
  if (columnOf(task) === col) return null;
  return col === "todo" ? "pending" : col === "in_progress" ? "in_progress" : "completed";
}
