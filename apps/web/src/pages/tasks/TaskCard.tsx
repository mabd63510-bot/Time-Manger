import { ApiError, api, type TaskOut, type TaskStatus } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, PriorityIndicator } from "@time-manger/ui";
import { CalendarPlus, ChevronDown, ChevronUp, Pencil, Repeat, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { AppStatusBadge } from "../../components/AppStatusBadge";
import { CategoryBadge } from "../../components/CategoryBadge";
import { RemindersEditor } from "../../components/RemindersEditor";
import { useCategories } from "../../data/categories";
import { ErrorState, InlineError } from "../../components/common";
import { useResource, errorMessage } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { actionKey, TASK_ACTIONS, toStatusKey } from "../../lib/status";

export interface TaskCardProps {
  task: TaskOut;
  onChanged: (message?: string) => void;
  onEdit: (task: TaskOut) => void;
  onDelete: (task: TaskOut) => void;
  onSuggest?: (task: TaskOut) => void;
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

export function TaskCard({ task, onChanged, onEdit, onDelete, onSuggest }: TaskCardProps) {
  const { byId } = useCategories();
  const { t } = useTranslation();
  const fmt = useFormat();
  const describe = useTransitionError();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const status: TaskStatus = task.status;
  const [now] = useState(() => Date.now());
  const actions = TASK_ACTIONS[status].filter(
    // A missed task can be reopened only while its deadline is still ahead.
    (to) => !(status === "missed" && to === "pending" && (!task.deadline_at || Date.parse(task.deadline_at) <= now)),
  );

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

  const recurring = !!task.recurrence_rule;
  return (
    <Card data-testid="task-card" data-task-id={task.id} data-status={status}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <CardTitle as="h2" className="min-w-0 text-base">
          <span dir="auto">{task.title}</span>
        </CardTitle>
        <AppStatusBadge status={toStatusKey(status)} />
      </div>
      <dl className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <div className="flex items-center gap-2">
          <dt className="text-ink-muted">{t("tasks.priority")}</dt>
          <dd>
            <PriorityIndicator level={task.priority} label={t(`priority.${task.priority}`)} />
          </dd>
        </div>
        {task.category ? (
          <div className="flex items-center gap-2">
            <dt className="text-ink-muted">{t("tasks.category")}</dt>
            <dd>
              <CategoryBadge category={task.category_id ? byId.get(task.category_id) : undefined} label={task.category} />
            </dd>
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <dt className="text-ink-muted">{t("tasks.due")}</dt>
          <dd>{task.deadline_at ? fmt.dayTime(task.deadline_at) : t("tasks.noDeadline")}</dd>
        </div>
        {task.estimated_minutes ? (
          <div className="flex items-center gap-2">
            <dt className="text-ink-muted">{t("tasks.estimate")}</dt>
            <dd>{t("tasks.minutes", { n: task.estimated_minutes })}</dd>
          </div>
        ) : null}
        {recurring ? (
          <div className="flex items-center gap-2">
            <dt className="sr-only">{t("tasks.form.recurrence")}</dt>
            <dd className="inline-flex items-center gap-1 text-xs font-medium">
              <Repeat aria-hidden="true" className="size-3.5" />
              {t("tasks.repeats")}
            </dd>
          </div>
        ) : null}
      </dl>
      {task.description ? (
        <p dir="auto" className="mt-2 text-sm whitespace-pre-line">
          {task.description}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {actions.map((to) => (
          <Button key={to} size="sm" variant={to === "completed" ? "primary" : "secondary"} disabled={busy} onClick={() => void move(to)}>
            {t(actionKey(status, to))}
          </Button>
        ))}
        {onSuggest && (status === "pending" || status === "in_progress" || status === "missed") ? (
          <Button size="sm" variant="secondary" onClick={() => onSuggest(task)}>
            <CalendarPlus aria-hidden="true" className="size-4" />
            {t("suggest.button")}
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => onEdit(task)}>
          <Pencil aria-hidden="true" className="size-4" />
          {t("common.edit")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onDelete(task)}>
          <Trash2 aria-hidden="true" className="size-4" />
          {t("common.delete")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ms-auto"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
          {t("tasks.details")}
        </Button>
      </div>
      {error ? (
        <div className="mt-2">
          <InlineError>{error}</InlineError>
        </div>
      ) : null}
      {open ? <TaskDetails task={task} onChanged={onChanged} /> : null}
    </Card>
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
    <div className="mt-3 grid gap-4 border-t border-subtle pt-3 md:grid-cols-2">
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
