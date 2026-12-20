import { ApiError, api, type TaskOut } from "@time-manger/contracts";
import { Button, EmptyState, PageHeader, SegmentedControl, Select, cn, focusRing } from "@time-manger/ui";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert, Inbox, ListChecks, Plus } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, InlineError } from "../components/common";
import { useCategories } from "../data/categories";
import { usePrefs } from "../data/prefs";
import { errorMessage, useResource } from "../data/useResource";
import { intlLocale } from "../i18n";
import { useFormat } from "../i18n/useFormat";
import { TASK_ACTIONS } from "../lib/status";
import { BOARD_COLUMNS, buildDayBoard, dayBounds, dropStatus, type BoardColumn } from "../lib/taskBoard";
import { moveTaskToDay } from "./tasks/moveTask";
import { MoveDayDialog, TaskCard, TaskDetailsDialog } from "./tasks/TaskCard";
import { SuggestDialog } from "./tasks/SuggestDialog";
import { TaskDialog } from "./tasks/TaskDialog";

const PRIORITIES = ["urgent", "high", "medium", "low"] as const;

/** Cards drawn in the Overdue and No date strips before "Show all". */
const STRIP_FIRST = 12;

export function TasksPage() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const tasks = useResource(() => api.tasks.list(), []);
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [dayOffset, setDayOffset] = useState(0); // 0 = today
  // Long strips draw only the first few cards until "Show all" (339 overdue took 2.1 s on a phone).
  const [openStrip, setOpenStrip] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<TaskOut | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<TaskOut | null>(null);
  const [suggesting, setSuggesting] = useState<TaskOut | null>(null);
  const [moving, setMoving] = useState<TaskOut | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [needsSubtaskChoice, setNeedsSubtaskChoice] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  // The strip shows the week that holds the chosen day; "now" is taken again whenever the tasks reload.
  const [now, setNow] = useState(() => new Date());
  const week = Math.floor(dayOffset / 7) * 7;
  const stripDays = useMemo(() => Array.from({ length: 7 }, (_, i) => dayBounds(now, week + i, timeZone)), [now, week, timeZone]);
  const day = useMemo(() => dayBounds(now, dayOffset, timeZone), [now, dayOffset, timeZone]);
  const sessions = useResource(
    () => api.sessions.list({ start: stripDays[0]!.start.toISOString(), end: stripDays[6]!.end.toISOString() }),
    [stripDays[0]!.start.getTime()],
  );

  // Subtasks are shown inside their parent's details.
  const top = useMemo(() => (tasks.data?.items ?? []).filter((x) => !x.parent_task_id), [tasks.data]);
  const { categories: allCategories } = useCategories();
  // In the order set in Settings → Categories; plain labels (no category record) after them by name.
  const categories = useMemo(() => {
    const used = new Set(top.map((x) => x.category).filter((c): c is string => !!c));
    const ordered = allCategories.map((c) => c.name).filter((n) => used.has(n));
    const rest = [...used].filter((n) => !ordered.includes(n)).sort((a, b) => a.localeCompare(b, i18n.language));
    return [...ordered, ...rest];
  }, [top, allCategories, i18n.language]);
  // A chosen category that no task has any more (renamed or deleted) falls back to "All", so the
  // list is never filtered by something the menu no longer shows.
  const activeCategory = categories.includes(category) ? category : "all";
  const filtered = useMemo(
    () => top.filter((x) => (priority === "all" || x.priority === priority) && (activeCategory === "all" || x.category === activeCategory)),
    [top, priority, activeCategory],
  );
  const allSessions = useMemo(() => sessions.data ?? [], [sessions.data]);
  const board = useMemo(() => buildDayBoard(filtered, allSessions, day), [filtered, allSessions, day]);
  const counts = useMemo(
    () => stripDays.map((d) => {
      const b = buildDayBoard(filtered, allSessions, d);
      return b.todo.length + b.in_progress.length;
    }),
    [filtered, allSessions, stripDays],
  );
  const details = useMemo(() => top.find((x) => x.id === detailsId) ?? null, [top, detailsId]);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<BoardColumn | null>(null);
  // Phones show one column at a time (the switcher above the board); wide screens show all three.
  const [phoneCol, setPhoneCol] = useState<BoardColumn>("todo");

  // Drag a card to another column: To do = back to pending, In progress = start, Done = complete.
  // The buttons and the ⋯ menu on each card do the same for keyboard and screen reader users.
  async function dropOn(col: BoardColumn, id: string | null) {
    setDropCol(null);
    setDragId(null);
    const task = top.find((x) => x.id === id);
    if (!task) return;
    const to = dropStatus(task, col);
    if (!to) return;
    try {
      // Done -> In progress has no direct step: reopen first, then start.
      const direct = TASK_ACTIONS[task.status].includes(to);
      if (!direct) await api.tasks.transition(task.id, "pending");
      const res = direct || to !== "pending" ? await api.tasks.transition(task.id, to) : null;
      if (res?.next_task?.deadline_at) {
        changed(t("tasks.nextCreated", { title: res.next_task.title, due: fmt.dayTime(res.next_task.deadline_at) }));
        return;
      }
      changed(t("tasks.board.moved", { title: task.title, column: t(`tasks.board.${col}`) }));
    } catch (e) {
      changed(t("tasks.board.moveFailed", { title: task.title, reason: errorMessage(e) }));
    }
  }

  async function doToday(task: TaskOut) {
    try {
      await moveTaskToDay(task, dayBounds(new Date(), 0, timeZone).start, timeZone);
      changed(t("tasks.board.movedTo", { title: task.title, day: t("tasks.board.today") }));
    } catch (e) {
      changed(t("tasks.board.moveFailed", { title: task.title, reason: errorMessage(e) }));
    }
  }

  function changed(message?: string) {
    setNotice(message ?? null);
    setNow(new Date());
    tasks.reload();
    sessions.reload();
  }

  async function remove(subtasks?: "delete" | "detach") {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await api.tasks.remove(deleting.id, subtasks);
      closeDelete();
      changed();
    } catch (e) {
      if (e instanceof ApiError && e.code === "task_has_subtasks") setNeedsSubtaskChoice(true);
      else setDeleteError(errorMessage(e));
    }
  }

  function closeDelete() {
    setDeleting(null);
    setNeedsSubtaskChoice(false);
    setDeleteError(null);
  }

  const rtl = i18n.dir() === "rtl";
  const Prev = rtl ? ChevronRight : ChevronLeft;
  const Next = rtl ? ChevronLeft : ChevronRight;
  const countLabel = (n: number) => (n === 1 ? t("tasks.board.countOne") : t("tasks.board.count", { count: n }));
  const cardProps = {
    onChanged: changed,
    onEdit: setEditing,
    onDelete: setDeleting,
    onSuggest: setSuggesting,
    onMove: setMoving,
    onDetails: (x: TaskOut) => setDetailsId(x.id),
  };

  const filters = [
    { id: "f-category", label: t("tasks.category"), all: t("tasks.board.allCategories"), value: activeCategory, set: setCategory, options: categories.map((c) => [c, t(`category.${c}`, { defaultValue: c })] as const) },
    { id: "f-priority", label: t("tasks.priority"), all: t("tasks.board.allPriorities"), value: priority, set: setPriority, options: PRIORITIES.map((p) => [p, t(`priority.${p}`)] as const) },
  ];

  const strip = (kind: "overdue" | "undated", items: TaskOut[], icon: ReactNode) =>
    items.length === 0 ? null : (
      <section
        aria-labelledby={`strip-${kind}`}
        data-testid={`strip-${kind}`}
        className={cn(
          "flex min-w-0 gap-2 rounded-lg border p-2.5 max-md:flex-col md:items-center md:gap-2.5",
          kind === "overdue" ? "border-status-missed/30 bg-status-missed-soft" : "border-subtle bg-canvas",
        )}
      >
        <h2 id={`strip-${kind}`} className={cn("flex shrink-0 items-center gap-1.5 ps-1 pe-2 text-sm font-semibold", kind === "overdue" && "text-status-missed")}>
          {icon}
          {t(kind === "overdue" ? "tasks.board.overdue" : "tasks.board.nodate")} · {items.length}
        </h2>
        <ul className="-m-1 flex min-w-0 gap-2 overflow-x-auto p-1" aria-labelledby={`strip-${kind}`}>
          {(openStrip[kind] ? items : items.slice(0, STRIP_FIRST)).map((x) => (
            <li key={x.id} className="flex">
              <TaskCard task={x} variant="mini" day={day} onDoToday={(task) => void doToday(task)} {...cardProps} />
            </li>
          ))}
        </ul>
        {items.length > STRIP_FIRST ? (
          <Button
            size="sm"
            variant="secondary"
            className="shrink-0 self-start md:self-center"
            data-testid={`strip-${kind}-all`}
            aria-expanded={!!openStrip[kind]}
            onClick={() => setOpenStrip((o) => ({ ...o, [kind]: !o[kind] }))}
          >
            {openStrip[kind] ? t("tasks.board.showFewer") : t("tasks.board.showAll", { count: items.length })}
          </Button>
        ) : null}
      </section>
    );

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("tasks.intro")}
        descriptionClassName="max-md:hidden"
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" className="size-4" />
            {t("tasks.new")}
          </Button>
        }
      />

      <div className="flex items-stretch gap-2" role="group" aria-label={t("tasks.board.day")}>
        <Button variant="secondary" size="sm" className="size-9 shrink-0 self-center p-0" aria-label={t("tasks.board.prev")} onClick={() => setDayOffset((d) => d - 1)}>
          <Prev aria-hidden="true" className="size-4" />
        </Button>
        <ul className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 pb-1">
          {stripDays.map((d, i) => {
            const offset = week + i;
            const on = offset === dayOffset;
            return (
              <li key={offset} className="min-w-14 flex-1">
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${offset === 0 ? `${t("tasks.board.today")}, ` : ""}${fmt.long(d.start)}, ${countLabel(counts[i]!)}`}
                  onClick={() => setDayOffset(offset)}
                  className={cn(
                    "flex w-full flex-col items-center rounded-2xl border px-1 py-1.5 leading-tight",
                    on ? "border-accent bg-accent text-on-accent" : "border-subtle bg-surface text-ink hover:bg-accent-soft",
                    focusRing,
                  )}
                >
                  <span className={cn("text-xs", !on && "text-ink-muted")}>{offset === 0 ? t("tasks.board.today") : weekdayShort(d.start, intlLocale(i18n.language), timeZone)}</span>
                  <span className="text-lg font-semibold">{dayNumber(d.start, timeZone)}</span>
                  <span className={cn("text-[0.7rem] max-md:hidden", !on && "text-ink-muted")}>{countLabel(counts[i]!)}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <Button variant="secondary" size="sm" className="size-9 shrink-0 self-center p-0" aria-label={t("tasks.board.next")} onClick={() => setDayOffset((d) => d + 1)}>
          <Next aria-hidden="true" className="size-4" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold" aria-live="polite" data-testid="board-day">
          {day.isToday ? `${t("tasks.board.today")} · ` : ""}
          {fmt.long(day.start)}
        </h2>
        {!day.isToday ? (
          <Button variant="secondary" size="sm" onClick={() => setDayOffset(0)}>
            {t("tasks.board.today")}
          </Button>
        ) : null}
        <div className="ms-auto flex gap-2">
          {filters.map((f) => (
            <Select
              key={f.id}
              id={f.id}
              aria-label={f.label}
              value={f.value}
              onChange={(e) => f.set(e.target.value)}
              className={cn("h-8 w-auto max-w-[11rem] truncate rounded-full px-3 text-xs", f.value !== "all" && "border-accent bg-accent-soft font-semibold")}
            >
              <option value="all">{f.all}</option>
              {f.options.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          ))}
        </div>
      </div>

      <div aria-live="polite">{notice ? <p className="rounded-md border border-subtle bg-surface p-2 text-sm">{notice}</p> : null}</div>

      {tasks.error ? (
        <ErrorState error={tasks.error} onRetry={tasks.reload} />
      ) : !tasks.data ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : top.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="size-8" />}
          title={t("tasks.noneTitle")}
          description={t("tasks.noneText")}
          action={<Button onClick={() => setCreating(true)}>{t("tasks.new")}</Button>}
        />
      ) : (
        <>
          {strip("overdue", board.overdue, <CircleAlert aria-hidden="true" className="size-4" />)}
          {strip("undated", board.undated, <Inbox aria-hidden="true" className="size-4" />)}
          <SegmentedControl<BoardColumn>
            aria-label={t("tasks.board.show")}
            className="grid w-full grid-cols-3 lg:hidden"
            value={phoneCol}
            onChange={setPhoneCol}
            options={BOARD_COLUMNS.map((c) => ({ value: c, label: `${t(`tasks.board.${c}`)} · ${board[c].length}` }))}
          />
          <div className="grid items-start gap-4 lg:grid-cols-3" data-testid="task-board">
            {BOARD_COLUMNS.map((col) => (
              <section
                key={col}
                aria-labelledby={`col-${col}`}
                data-testid={`col-${col}`}
                data-drop-target={dropCol === col ? "true" : undefined}
                onDragOver={(e) => {
                  if (!dragId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dropCol !== col) setDropCol(col);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void dropOn(col, e.dataTransfer.getData("text/x-task-id") || dragId);
                }}
                className={cn(
                  "min-w-0 space-y-2.5 rounded-lg border p-3 transition-colors max-lg:border-0 max-lg:bg-transparent max-lg:p-0 max-lg:shadow-none",
                  col !== phoneCol && "max-lg:hidden",
                  dropCol === col ? "border-2 border-dashed border-accent bg-accent-soft" : "border-subtle bg-canvas",
                )}
              >
                <h2 id={`col-${col}`} className="flex items-center gap-2 px-1 text-base font-semibold max-lg:sr-only">
                  <span>{t(`tasks.board.${col}`)}</span>
                  <span className="rounded-full bg-ink/10 px-2 text-xs font-semibold" aria-label={countLabel(board[col].length)}>
                    {board[col].length}
                  </span>
                </h2>
                {board[col].length === 0 ? (
                  <p className="px-1 py-2 text-sm text-ink">{t(`tasks.board.${col}Empty`)}</p>
                ) : (
                  <ul className="space-y-2.5" aria-labelledby={`col-${col}`}>
                    {board[col].map((x) => (
                      <li
                        key={x.id}
                        draggable
                        data-testid="board-item"
                        className={cn("cursor-grab active:cursor-grabbing", dragId === x.id && "opacity-50")}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/x-task-id", x.id);
                          e.dataTransfer.effectAllowed = "move";
                          setDragId(x.id);
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropCol(null);
                        }}
                      >
                        <TaskCard task={x} day={day} session={board.sessions.get(x.id)} {...cardProps} />
                      </li>
                    ))}
                  </ul>
                )}
                {col === "done" && board.closed.length > 0 ? (
                  <div className="border-t border-ink/10 pt-2">
                    <button
                      type="button"
                      aria-expanded={showClosed}
                      onClick={() => setShowClosed((s) => !s)}
                      className={cn("flex w-full items-center gap-2 rounded-md px-1 py-1 text-start text-sm text-ink hover:bg-accent-soft", focusRing)}
                    >
                      {showClosed ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
                      {board.closed.length === 1 ? t("tasks.board.closedOne") : t("tasks.board.closed", { count: board.closed.length })}
                    </button>
                    {showClosed ? (
                      <ul className="mt-2 space-y-2.5" aria-label={t("tasks.board.closedList")}>
                        {board.closed.map((x) => (
                          <li key={x.id}>
                            <TaskCard task={x} day={day} {...cardProps} />
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </section>
            ))}
          </div>
        </>
      )}

      <TaskDialog
        open={creating || editing !== null}
        task={editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        onSaved={(_task, keepOpen) => {
          if (!keepOpen) {
            setCreating(false);
            setEditing(null);
          }
          changed();
        }}
      />

      <SuggestDialog
        task={suggesting}
        onClose={() => setSuggesting(null)}
        onCreated={(n) => {
          setSuggesting(null);
          changed(t("suggest.created", { count: n }));
        }}
      />

      <MoveDayDialog
        task={moving}
        onClose={() => setMoving(null)}
        onMoved={(message) => {
          setMoving(null);
          changed(message);
        }}
      />

      <TaskDetailsDialog task={details} onClose={() => setDetailsId(null)} onChanged={() => tasks.reload()} />

      <ConfirmDialog
        open={deleting !== null}
        title={t("tasks.deleteTitle")}
        description={deleting ? t("tasks.deleteText", { title: deleting.title }) : ""}
        confirmLabel={needsSubtaskChoice ? t("tasks.deleteWithSubtasks") : t("common.delete")}
        onCancel={closeDelete}
        onConfirm={() => remove(needsSubtaskChoice ? "delete" : undefined)}
        extraActions={
          needsSubtaskChoice ? (
            <Button variant="secondary" onClick={() => void remove("detach")}>
              {t("tasks.keepSubtasks")}
            </Button>
          ) : null
        }
      >
        {needsSubtaskChoice ? <p className="text-sm font-medium">{t("tasks.hasSubtasks")}</p> : null}
        {deleteError ? <InlineError>{deleteError}</InlineError> : null}
      </ConfirmDialog>
    </div>
  );
}

function weekdayShort(d: Date, lng: string, timeZone: string) {
  return new Intl.DateTimeFormat(lng, { weekday: "short", timeZone }).format(d);
}

function dayNumber(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone }).format(d);
}
