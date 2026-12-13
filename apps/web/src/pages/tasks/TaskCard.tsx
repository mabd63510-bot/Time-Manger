import { ApiError, api, type SessionOut, type TaskOut, type TaskStatus } from "@time-manger/contracts";
import {
  Button,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Input,
  Label,
  PriorityIndicator,
  cn,
  focusRing,
} from "@time-manger/ui";
import {
  CalendarArrowUp,
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  Ellipsis,
  Flag,
  Info,
  Pause,
  Pencil,
  Play,
  Repeat,
  RotateCcw,
  Tag,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AppStatusBadge } from "../../components/AppStatusBadge";
import { CategoryBadge } from "../../components/CategoryBadge";
import { RemindersEditor } from "../../components/RemindersEditor";
import { useCategories } from "../../data/categories";
import { usePrefs } from "../../data/prefs";
import { ErrorState, InlineError } from "../../components/common";
import { useResource, errorMessage } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { actionKey, statusLabelKey, TASK_ACTIONS, toStatusKey } from "../../lib/status";
import { CategoryIcon } from "../../components/CategoryIcon";
import { categoryBandClass, categorySolidClass } from "../../lib/categoryStyle";
import { isEndOfDay } from "../../lib/taskBoard";
import { moveTaskToDay } from "./moveTask";
import { instantToWall, wallToInstant } from "../../lib/tz";

export interface TaskCardProps {
  task: TaskOut;
  /** "card" = a board card; "mini" = a one-line item in the Overdue / No date strips. */
  variant?: "card" | "mini";
  /** The day the board shows; a deadline on that day is shown as a time only. */
  day?: { start: Date; end: Date };
  /** The task's work session on that day, if any. */
  session?: SessionOut | undefined;
  onChanged: (message?: string) => void;
  onEdit: (task: TaskOut) => void;
  onDelete: (task: TaskOut) => void;
  onSuggest?: (task: TaskOut) => void;
  onMove?: (task: TaskOut) => void;
  onDetails?: (task: TaskOut) => void;
  /** Mini items: move the deadline to today. */
  onDoToday?: (task: TaskOut) => void;
}

/** Shows why the API refused a transition (409 invalid_transition lists what is allowed). */
function useTransitionError() {
  const { t } = useTranslation();
  return (e: unknown): string => {
    if (e instanceof ApiError && e.code === "invalid_transition") {
      const allowed = (e.details as { allowed?: string[] } | null)?.allowed;
      const list = allowed?.length ? ` ${t("tasks.allowedNow", { list: allowed.map((s) => t(`status.${s}`)).join(", ") })}` : "";
      return `${e.message}${list}`;
    }
    return errorMessage(e);
  };
}

const ACTION_ICON: Partial<Record<TaskStatus, ReactNode>> = {
  in_progress: <Play aria-hidden="true" className="size-4" />,
  completed: <Check aria-hidden="true" className="size-4" />,
  canceled: <X aria-hidden="true" className="size-4" />,
};

/** One-line cards: a small square in the category color with its icon (dashed grey for none). */
function CatSquare({ category }: { category: { color_token: string; icon: string | null } | undefined }) {
  return (
    <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center rounded-md", categorySolidClass(category?.color_token))}>
      <CategoryIcon name={category?.icon} className="size-3.5" />
    </span>
  );
}

/** The round marker at the start of a card: priority colour while open, a green tick when done. */
function Marker({ task }: { task: TaskOut }) {
  if (task.status === "completed")
    return (
      <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-status-completed text-white">
        <Check className="size-3.5" strokeWidth={3} />
      </span>
    );
  const ring =
    task.status === "canceled" || task.status === "missed"
      ? "border-strong"
      : task.priority === "urgent" || task.priority === "high"
        ? "border-status-missed"
        : task.priority === "medium"
          ? "border-status-pending"
          : "border-strong";
  return <span aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0 rounded-full border-2", ring)} />;
}

export function TaskCard({ task, variant = "card", day, session, onChanged, onEdit, onDelete, onSuggest, onMove, onDetails, onDoToday }: TaskCardProps) {
  const { byId } = useCategories();
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const describe = useTransitionError();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { categories } = useCategories();
  const cat = task.category_id ? byId.get(task.category_id) : undefined;
  const status: TaskStatus = task.status;
  const [now] = useState(() => Date.now());
  const actions = TASK_ACTIONS[status].filter(
    // A missed task can be reopened only while its deadline is still ahead.
    (to) => !(status === "missed" && to === "pending" && (!task.deadline_at || Date.parse(task.deadline_at) <= now)),
  );
  // One clear next step on the card; everything else lives under ⋯.
  const main: TaskStatus[] =
    variant === "mini" ? [] : status === "pending" ? ["in_progress", "completed"] : status === "in_progress" || status === "missed" ? ["completed"] : [];
  const extra = actions.filter((to) => !main.includes(to));
  const open = status === "pending" || status === "in_progress" || status === "missed";

  async function move(to: TaskStatus) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.tasks.transition(task.id, to);
      onChanged(
        res.next_task?.deadline_at
          ? t("tasks.nextCreated", { title: res.next_task.title, due: fmt.dayTime(res.next_task.deadline_at) })
          : undefined,
      );
    } catch (e) {
      setError(describe(e));
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  /** Quick "Category ▸" from the ⋯ menu. */
  async function setCategory(id: string) {
    setError(null);
    try {
      await api.tasks.update(task.id, { category_id: id || null });
      const name = id ? byId.get(id)?.name : undefined;
      onChanged(name ? t("categories.setTo", { name }) : t("categories.cleared"));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const dueOnDay = !!task.deadline_at && !!day && Date.parse(task.deadline_at) >= day.start.getTime() && Date.parse(task.deadline_at) < day.end.getTime();
  let due: ReactNode;
  if (status === "completed" && task.completed_at) due = t("tasks.board.doneAt", { time: fmt.time(task.completed_at) });
  else if (!task.deadline_at) due = t("tasks.noDeadline");
  else if (dueOnDay)
    due = (
      <span className="inline-flex items-center gap-1">
        <Flag aria-hidden="true" className="size-3.5" />
        <span className="sr-only">{t("tasks.due")}</span>
        {isEndOfDay(task.deadline_at, timeZone) ? t("tasks.board.endOfDay") : fmt.time(task.deadline_at)}
      </span>
    );
  else if (variant === "mini") due = t("tasks.board.wasDue", { when: fmt.day(task.deadline_at) });
  else due = t(status === "missed" ? "tasks.board.wasDue" : "tasks.board.dueOn", { when: fmt.dayTime(task.deadline_at) });

  const menu = (
    <DropdownMenu dir={i18n.dir()} modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" className="size-8 shrink-0 p-0" aria-label={t("tasks.board.more")} title={t("tasks.board.more")}>
          <Ellipsis aria-hidden="true" className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4}>
        {extra.map((to) => (
          <MenuItem key={to} icon={to === "pending" ? status === "in_progress" ? <Pause className="size-4" /> : <RotateCcw className="size-4" /> : ACTION_ICON[to]} onSelect={() => void move(to)}>
            {t(actionKey(status, to))}
          </MenuItem>
        ))}
        {onSuggest && open ? (
          <MenuItem icon={<CalendarPlus className="size-4" />} onSelect={() => onSuggest(task)}>
            {t("suggest.button")}
          </MenuItem>
        ) : null}
        {onMove && open ? (
          <MenuItem icon={<CalendarArrowUp className="size-4" />} onSelect={() => onMove(task)}>
            {t("tasks.board.moveDay")}
          </MenuItem>
        ) : null}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent-soft data-[state=open]:bg-accent-soft">
            <Tag aria-hidden="true" className="size-4" />
            {t("categories.quick")}
            <span aria-hidden="true" className="ms-auto text-ink-muted rtl:rotate-180">
              ›
            </span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent sideOffset={4} data-testid="category-menu">
            {[{ id: "", name: t("categories.noneOption"), color_token: null, icon: null }, ...categories].map((c) => {
              const on = (task.category_id ?? "") === c.id;
              return (
                <DropdownMenuItem
                  key={c.id || "none"}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent-soft"
                  onSelect={() => void setCategory(c.id)}
                >
                  <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center rounded-md", categorySolidClass(c.color_token))}>
                    <CategoryIcon name={c.icon} className="size-3.5" />
                  </span>
                  <span dir="auto" className="min-w-0 flex-1 truncate">
                    {c.name}
                  </span>
                  {on ? <Check aria-label={t("categories.current")} className="size-4 shrink-0" /> : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <MenuItem icon={<Pencil className="size-4" />} onSelect={() => onEdit(task)}>
          {t("common.edit")}
        </MenuItem>
        {onDetails ? (
          <MenuItem icon={<Info className="size-4" />} onSelect={() => onDetails(task)}>
            {t("tasks.details")}
          </MenuItem>
        ) : null}
        <MenuItem icon={<Trash2 className="size-4" />} danger onSelect={() => onDelete(task)}>
          {t("common.delete")}
        </MenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const statusText =
    status === "missed" || status === "canceled" ? (
      <AppStatusBadge status={toStatusKey(status)} />
    ) : (
      <span className="sr-only" data-status={status}>
        {t(statusLabelKey(status))}
      </span>
    );

  if (variant === "mini") {
    return (
      <div
        data-testid="task-card"
        data-task-id={task.id}
        data-status={status}
        className="flex max-w-[26rem] shrink-0 items-center gap-2 rounded-lg border border-subtle bg-surface py-1.5 ps-3 pe-1.5 text-sm"
      >
        <CatSquare category={cat} />
        <Marker task={task} />
        <div className="min-w-0">
          <h3 className="truncate font-medium" dir="auto" title={task.title}>
            {task.title}
          </h3>
          <p className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs whitespace-nowrap text-ink-muted">
            {statusText}
            {task.deadline_at ? <span className="truncate">{due}</span> : null}
          </p>
        </div>
        {onDoToday ? (
          <Button size="sm" variant="ghost" className="shrink-0 px-2 font-semibold text-accent" disabled={busy} onClick={() => onDoToday(task)}>
            {t("tasks.board.doToday")}
          </Button>
        ) : null}
        {menu}
        {error ? <InlineError>{error}</InlineError> : null}
      </div>
    );
  }

  const recurring = !!task.recurrence_rule;
  return (
    <article
      data-testid="task-card"
      data-task-id={task.id}
      data-status={status}
      aria-labelledby={`task-${task.id}`}
      data-category={cat?.color_token ?? "none"}
      className="overflow-hidden rounded-lg border border-subtle bg-surface p-3 text-ink"
    >
      {/* "Tinted blocks": a light band in the category color across the top of the card. */}
      <div data-testid="card-band" className={cn("-mx-3 -mt-3 flex items-start gap-2 px-3 pt-3", cat ? cn(categoryBandClass(cat.color_token), "pb-2") : "pb-0")}>
        <Marker task={task} />
        <h3 id={`task-${task.id}`} className={cn("min-w-0 flex-1 text-[0.95rem] leading-snug font-semibold", status === "completed" && "text-ink-muted line-through")}>
          <span dir="auto">{task.title}</span>
        </h3>
        <PriorityIndicator level={task.priority} label={t(`priority.${task.priority}`)} className="shrink-0" />
      </div>
      <dl className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-ink-muted">
        <dt className="sr-only">{t("tasks.status")}</dt>
        <dd>{statusText}</dd>
        {task.category ? (
          <>
            <dt className="sr-only">{t("tasks.category")}</dt>
            <dd>
              <CategoryBadge variant="solid" category={cat} label={task.category} />
            </dd>
          </>
        ) : null}
        <dt className="sr-only">{t("tasks.due")}</dt>
        <dd>{due}</dd>
        {task.event ? (
          <>
            <dt className="sr-only">{t("link.linkedEvent")}</dt>
            <dd className="min-w-0 max-w-full">
              <Link
                to={`/calendar?event=${encodeURIComponent(task.event.id)}&at=${encodeURIComponent(task.event.start_at)}`}
                data-testid="event-chip"
                aria-label={t("link.chipLabel", { title: task.event.title, when: fmt.dayTime(task.event.start_at) })}
                className={cn(
                  "inline-flex max-w-full items-center gap-1 rounded-full border border-accent bg-accent-soft px-2 py-0.5 font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                  task.event.status === "canceled" && "border-subtle text-ink-muted line-through",
                )}
              >
                <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
                <span dir="auto" className="truncate">
                  {task.event.title}
                </span>
                <bdi className="shrink-0 font-normal">· {task.event.all_day ? fmt.day(task.event.start_at) : fmt.dayTime(task.event.start_at)}</bdi>
              </Link>
            </dd>
          </>
        ) : null}
        {session ? (
          <>
            <dt className="sr-only">{t("tasks.board.session")}</dt>
            <dd className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">
              <Clock aria-hidden="true" className="size-3.5" />
              {t("tasks.board.session")} <span dir="ltr">{fmt.timeRange(session.start_at, session.end_at)}</span>
            </dd>
          </>
        ) : null}
        {task.estimated_minutes ? (
          <>
            <dt className="sr-only">{t("tasks.estimate")}</dt>
            <dd className="inline-flex items-center gap-1">
              <Timer aria-hidden="true" className="size-3.5" />
              {t("tasks.minutes", { n: task.estimated_minutes })}
            </dd>
          </>
        ) : null}
        {recurring ? (
          <>
            <dt className="sr-only">{t("tasks.form.recurrence")}</dt>
            <dd className="inline-flex items-center gap-1">
              <Repeat aria-hidden="true" className="size-3.5" />
              {t("tasks.repeats")}
            </dd>
          </>
        ) : null}
      </dl>
      {task.description ? (
        <p dir="auto" className="mt-1.5 line-clamp-2 text-xs whitespace-pre-line text-ink-muted">
          {task.description}
        </p>
      ) : null}
      <div className="mt-2.5 flex items-center gap-2">
        {main
          .filter((to) => actions.includes(to))
          .map((to) => (
            <Button key={to} size="sm" variant={to === "completed" ? "primary" : "secondary"} disabled={busy} onClick={() => void move(to)}>
              {ACTION_ICON[to]}
              {t(actionKey(status, to))}
            </Button>
          ))}
        <span className="flex-1" />
        {menu}
      </div>
      {error ? (
        <div className="mt-2">
          <InlineError>{error}</InlineError>
        </div>
      ) : null}
    </article>
  );
}

function MenuItem({ icon, danger, onSelect, children }: { icon?: ReactNode; danger?: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      className={cn(
        "flex h-10 cursor-pointer items-center gap-2.5 px-3 text-sm outline-none data-[highlighted]:bg-accent-soft",
        danger ? "text-status-missed" : "text-ink",
        focusRing,
      )}
    >
      <span aria-hidden="true" className="grid size-4 place-items-center">
        {icon}
      </span>
      {children}
    </DropdownMenuItem>
  );
}

/** Subtasks, change history and reminders of one task, in a pop-up. */
export function TaskDetailsDialog({ task, onClose, onChanged }: { task: TaskOut | null; onClose: () => void; onChanged: (m?: string) => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={task !== null}
      onClose={onClose}
      title={task?.title ?? ""}
      className="w-[min(44rem,calc(100vw-1.5rem))]"
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      {task ? <TaskDetails task={task} onChanged={onChanged} /> : null}
    </Dialog>
  );
}

function TaskDetails({ task, onChanged }: { task: TaskOut; onChanged: (m?: string) => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const subs = useResource(() => api.tasks.subtasks(task.id), [task.id, task.updated_at]);
  const history = useResource(() => api.tasks.history(task.id), [task.id, task.updated_at]);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function addSub(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    try {
      await api.tasks.createSubtask(task.id, { title: title.trim() });
      setTitle("");
      subs.reload();
      onChanged();
    } catch (ex) {
      setError(errorMessage(ex));
    }
  }

  async function completeSub(id: string) {
    setError(null);
    try {
      await api.tasks.transition(id, "completed");
      subs.reload();
      history.reload();
    } catch (ex) {
      setError(errorMessage(ex));
    }
  }

  const subtasks = subs.data?.items ?? [];
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {task.description ? (
        <p dir="auto" className="text-sm whitespace-pre-line md:col-span-2">
          {task.description}
        </p>
      ) : null}
      <section aria-label={t("tasks.subtasks")} className="space-y-2">
        <h3 className="text-sm font-semibold">{t("tasks.subtasks")}</h3>
        {subs.error ? <ErrorState error={subs.error} onRetry={subs.reload} /> : null}
        {subs.data && subtasks.length === 0 ? <p className="text-sm text-ink-muted">{t("tasks.noSubtasks")}</p> : null}
        <ul className="space-y-2">
          {subtasks.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span dir="auto">{s.title}</span>
              <span className="flex items-center gap-2">
                <AppStatusBadge status={toStatusKey(s.status)} />
                {s.status === "pending" || s.status === "in_progress" ? (
                  <Button size="sm" variant="secondary" onClick={() => void completeSub(s.id)}>
                    {t("tasks.action.complete")}
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
        <form className="flex gap-2" onSubmit={(e) => void addSub(e)}>
          <Input
            dir="auto"
            aria-label={t("tasks.newSubtask")}
            placeholder={t("tasks.newSubtask")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            {t("common.add")}
          </Button>
        </form>
        {error ? <InlineError>{error}</InlineError> : null}
      </section>
      <section aria-label={t("tasks.history")} className="space-y-2">
        <h3 className="text-sm font-semibold">{t("tasks.history")}</h3>
        {history.error ? <ErrorState error={history.error} onRetry={history.reload} /> : null}
        {history.data && history.data.length === 0 ? <p className="text-sm text-ink-muted">{t("tasks.noHistory")}</p> : null}
        <ol className="max-h-56 space-y-1 overflow-y-auto text-xs" tabIndex={0} aria-label={t("tasks.history")}>
          {(history.data ?? []).map((h) => (
            <li key={h.id}>
              <span className="text-ink-muted">{fmt.dayTime(h.at)}</span>{" "}
              <span className="font-medium">{h.field}</span>: <span dir="auto">{h.old_value ?? "—"}</span> →{" "}
              <span dir="auto">{h.new_value ?? "—"}</span> <span className="text-ink-muted">({h.actor})</span>
            </li>
          ))}
        </ol>
      </section>
      {task.deadline_at ? (
        <div className="md:col-span-2">
          <RemindersEditor targetType="deadline" targetId={task.id} anchorLabel={t("reminders.anchor.deadline")} />
        </div>
      ) : (
        <p className="text-xs text-ink-muted md:col-span-2">{t("reminders.needsDeadline")}</p>
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const dateValue = (instant: Date | string, tz: string) => {
  const w = instantToWall(instant, tz);
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`;
};

/** "Move to another day": pick a date; the task keeps its clock time. */
export function MoveDayDialog({ task, onClose, onMoved }: { task: TaskOut | null; onClose: () => void; onMoved: (message: string) => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const [value, setValue] = useState("");
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (task && shownFor !== task.id) {
    setShownFor(task.id);
    setValue(dateValue(task.deadline_at ?? new Date(), timeZone));
    setError(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!task) return;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) {
      setError(t("tasks.board.pickDay"));
      return;
    }
    const start = wallToInstant(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])), timeZone);
    setBusy(true);
    try {
      await moveTaskToDay(task, start, timeZone);
      setShownFor(null);
      onMoved(t("tasks.board.movedTo", { title: task.title, day: fmt.long(start) }));
    } catch (ex) {
      setError(errorMessage(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={task !== null}
      onClose={() => {
        setShownFor(null);
        onClose();
      }}
      title={t("tasks.board.moveDay")}
      description={task?.title}
    >
      <form className="space-y-3" onSubmit={(e) => void save(e)}>
        <div className="space-y-1">
          <Label htmlFor="move-day">{t("tasks.board.newDay")}</Label>
          <Input id="move-day" type="date" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        {error ? <InlineError>{error}</InlineError> : null}
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setShownFor(null);
              onClose();
            }}
          >
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {t("tasks.board.moveSave")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
