import { ApiError, api, type TaskOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, EmptyState, Label, PageHeader, SegmentedControl, Select } from "@time-manger/ui";
import { ChevronLeft, ChevronRight, ListChecks, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, InlineError } from "../components/common";
import { usePrefs } from "../data/prefs";
import { errorMessage, useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { TASK_ACTIONS } from "../lib/status";
import { BOARD_COLUMNS, buildBoard, dropStatus, type BoardColumn } from "../lib/taskBoard";
import { addDays, startOfDay } from "../lib/tz";
import { TaskCard } from "./tasks/TaskCard";
import { SuggestDialog } from "./tasks/SuggestDialog";
import { TaskDialog } from "./tasks/TaskDialog";

const PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export function TasksPage() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const tasks = useResource(() => api.tasks.list(), []);
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [dayOffset, setDayOffset] = useState(0); // 0 = today
  const [editing, setEditing] = useState<TaskOut | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<TaskOut | null>(null);
  const [suggesting, setSuggesting] = useState<TaskOut | null>(null);
  const [needsSubtaskChoice, setNeedsSubtaskChoice] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Subtasks are shown inside their parent's card.
  const top = useMemo(() => (tasks.data?.items ?? []).filter((x) => !x.parent_task_id), [tasks.data]);
  const categories = useMemo(() => [...new Set(top.map((x) => x.category).filter((c): c is string => !!c))].sort(), [top]);

  const day = useMemo(() => {
    const start = addDays(startOfDay(new Date(), timeZone), dayOffset, timeZone);
    return { start, end: addDays(start, 1, timeZone) };
  }, [dayOffset, timeZone]);

  const board = useMemo(() => {
    const filtered = top
      .filter((x) => priority === "all" || x.priority === priority)
      .filter((x) => category === "all" || x.category === category);
    return buildBoard(filtered, day.start, day.end);
  }, [top, priority, category, day]);

  const [dragId, setDragId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<BoardColumn | null>(null);
  // Phones show one column at a time (the switcher above the board); wide screens show all three.
  const [phoneCol, setPhoneCol] = useState<BoardColumn>("todo");

  // Drag a card to another column: To do = reopen, Done = complete, Canceled = cancel.
  // The buttons on each card do the same for keyboard and screen reader users.
  async function dropOn(col: BoardColumn, id: string | null) {
    setDropCol(null);
    setDragId(null);
    const task = top.find((x) => x.id === id);
    if (!task) return;
    const to = dropStatus(task, col);
    if (!to) return;
    try {
      // Done <-> Canceled has no direct step: reopen first, then finish the other way.
      if (!TASK_ACTIONS[task.status].includes(to)) await api.tasks.transition(task.id, "pending");
      const res = await api.tasks.transition(task.id, to);
      changed(
        res.next_task?.deadline_at
          ? t("tasks.nextCreated", { title: res.next_task.title, due: fmt.dayTime(res.next_task.deadline_at) })
          : t("tasks.board.moved", { title: task.title, column: t(`tasks.board.${col}`) }),
      );
    } catch (e) {
      changed(t("tasks.board.moveFailed", { title: task.title, reason: errorMessage(e) }));
    }
  }

  function changed(message?: string) {
    setNotice(message ?? null);
    tasks.reload();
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

  const filters = [
    { id: "f-priority", label: t("tasks.priority"), value: priority, set: setPriority, options: PRIORITIES.map((p) => [p, t(`priority.${p}`)] as const) },
    { id: "f-category", label: t("tasks.category"), value: category, set: setCategory, options: categories.map((c) => [c, t(`category.${c}`, { defaultValue: c })] as const) },
  ];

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

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("tasks.board.day")}>
        <Button variant="secondary" size="sm" aria-label={t("tasks.board.prev")} onClick={() => setDayOffset((d) => d - 1)}>
          {i18n.dir() === "rtl" ? <ChevronRight aria-hidden="true" className="size-4" /> : <ChevronLeft aria-hidden="true" className="size-4" />}
        </Button>
        <Button variant={dayOffset === 0 ? "primary" : "secondary"} size="sm" aria-pressed={dayOffset === 0} onClick={() => setDayOffset(0)}>
          {t("tasks.board.today")}
        </Button>
        <Button variant="secondary" size="sm" aria-label={t("tasks.board.next")} onClick={() => setDayOffset((d) => d + 1)}>
          {i18n.dir() === "rtl" ? <ChevronLeft aria-hidden="true" className="size-4" /> : <ChevronRight aria-hidden="true" className="size-4" />}
        </Button>
        <p className="text-sm font-medium" aria-live="polite" data-testid="board-day">
          {fmt.long(day.start)}
        </p>
      </div>

      <Card>
        <CardTitle as="h2">{t("tasks.filters")}</CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {filters.map((f) => (
            <div key={f.id} className="space-y-1">
              <Label htmlFor={f.id}>{f.label}</Label>
              <Select id={f.id} value={f.value} onChange={(e) => f.set(e.target.value)}>
                <option value="all">{t("common.all")}</option>
                {f.options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      </Card>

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
        <SegmentedControl<BoardColumn>
          aria-label={t("tasks.board.show")}
          className="grid w-full grid-cols-3 lg:hidden"
          value={phoneCol}
          onChange={setPhoneCol}
          options={BOARD_COLUMNS.map((c) => ({ value: c, label: `${t(`tasks.board.${c}`)} · ${board[c].length}` }))}
        />
        <div className="grid gap-4 lg:grid-cols-3" data-testid="task-board">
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
              className={`min-h-40 min-w-0 space-y-3 rounded-lg border p-3 transition-colors ${col !== phoneCol ? "max-lg:hidden" : ""} ${dropCol === col ? "border-2 border-dashed border-accent bg-accent-soft" : "border-subtle bg-canvas"}`}
            >
              <h2 id={`col-${col}`} className="flex items-center justify-between text-base font-semibold">
                <span>{t(`tasks.board.${col}`)}</span>
                <span className="rounded-full bg-surface px-2 text-sm font-normal" aria-label={t("tasks.board.count", { count: board[col].length })}>
                  {board[col].length}
                </span>
              </h2>
              {col !== "todo" ? <p className="text-xs">{t(`tasks.board.${col}Hint`)}</p> : <p className="text-xs max-lg:hidden">{t("tasks.board.dragHint")}</p>}
              {board[col].length === 0 ? (
                <p className="text-sm">{t(`tasks.board.${col}Empty`)}</p>
              ) : (
                <ul className="space-y-3" aria-labelledby={`col-${col}`}>
                  {board[col].map((x) => (
                    <li
                      key={x.id}
                      draggable
                      data-testid="board-item"
                      className={`cursor-grab active:cursor-grabbing ${dragId === x.id ? "opacity-50" : ""}`}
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
                      <TaskCard task={x} onChanged={changed} onEdit={setEditing} onDelete={setDeleting} onSuggest={setSuggesting} />
                    </li>
                  ))}
                </ul>
              )}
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
