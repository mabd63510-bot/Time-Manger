import { api, type TaskOut } from "@time-manger/contracts";
import { Button, IconButton, Input, Select } from "@time-manger/ui";
import { ChevronRight, Link2, ListChecks, Plus, Unlink } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { InlineError } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { errorMessage, useResource } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { checklistOrder, isOpen, linkDefaults, linkPayload, linkedToOccurrence, progress, type LinkedEvent } from "../../lib/eventLink";
import { statusLabelKey } from "../../lib/status";
import { TaskDialog } from "../tasks/TaskDialog";

export interface GetReadyProps {
  /** The occurrence shown (for a repeating event: the one that was clicked). */
  event: LinkedEvent;
  /** Start of the series (a repeating event's first occurrence). */
  seriesStart: string;
  /** The calendar changed (a task was added, done or unlinked): refresh the badges. */
  onChanged: () => void;
}

/** The event's "Get ready" checklist: its linked tasks with progress, add and link. */
export function GetReady({ event, seriesStart, onChanged }: GetReadyProps) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { prefs } = usePrefs();
  const linked = useResource(() => api.tasks.list({ event_id: event.id }), [event.id]);
  const [title, setTitle] = useState("");
  const [linking, setLinking] = useState(false);
  const [pickId, setPickId] = useState("");
  const [open, setOpen] = useState<TaskOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const candidates = useResource(
    () => (linking ? api.tasks.list() : Promise.resolve(null)),
    [linking],
  );

  const tasks = checklistOrder(
    (linked.data?.items ?? []).filter((x) => linkedToOccurrence(x, event.id, event.start_at, event.is_recurring, seriesStart)),
  );
  const { done, total } = progress(tasks);
  const free = (candidates.data?.items ?? []).filter((x) => !x.event_id && isOpen(x.status));

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      linked.reload();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    const name = title.trim();
    if (!name) return;
    void act(async () => {
      await api.tasks.create({ title: name, ...linkPayload(event), ...linkDefaults(prefs, event) });
      setTitle("");
    });
  }

  function linkExisting() {
    const task = free.find((x) => x.id === pickId);
    if (!task) return;
    void act(async () => {
      const d = linkDefaults(prefs, event, { deadline: !!task.deadline_at, category: !!task.category_id });
      await api.tasks.update(task.id, { ...linkPayload(event), ...d });
      setLinking(false);
      setPickId("");
    });
  }

  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <section aria-labelledby="get-ready-title" className="space-y-2 rounded-md border border-subtle bg-canvas p-3" data-testid="get-ready">
      <div className="flex items-center gap-2">
        <ListChecks aria-hidden="true" className="size-4" />
        <h3 id="get-ready-title" className="text-sm font-semibold">
          {t("link.getReady")}
        </h3>
        {total ? <span className="ms-auto text-xs font-medium text-ink-muted">{t("link.progress", { done, total })}</span> : null}
      </div>
      {total ? (
        <div
          role="progressbar"
          aria-label={t("link.getReady")}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={t("link.progress", { done, total })}
          className="h-1.5 overflow-hidden rounded-full bg-accent-soft"
        >
          <div className="h-full rounded-full bg-status-completed" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {linked.data && tasks.length === 0 ? <p className="text-sm text-ink-muted">{t("link.noLinked")}</p> : null}
      <ul className="space-y-1.5">
        {tasks.map((x) => {
          const isDone = x.status === "completed";
          const canceled = x.status === "canceled";
          return (
            <li key={x.id} className="flex items-center gap-2 rounded-md border border-subtle bg-surface p-2">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-accent"
                checked={isDone}
                disabled={busy || canceled}
                aria-label={t("link.markDone", { title: x.title })}
                onChange={() => void act(() => api.tasks.transition(x.id, isDone ? "pending" : "completed"))}
              />
              <button
                type="button"
                className="min-w-0 flex-1 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                aria-label={t("link.openTask", { title: x.title })}
                onClick={() => setOpen(x)}
              >
                <span dir="auto" className={`block truncate text-sm font-medium ${isDone || canceled ? "text-ink-muted line-through" : ""}`}>
                  {x.title}
                </span>
                <span className="block text-xs text-ink-muted">
                  {t(statusLabelKey(x.status))}
                  {x.deadline_at ? <> · <bdi>{t("link.dueAt", { when: fmt.dayTime(x.deadline_at) })}</bdi></> : null}
                </span>
              </button>
              <IconButton
                className="size-8"
                variant="ghost"
                aria-label={t("link.unlinkTask", { title: x.title })}
                icon={<Unlink className="size-4" />}
                disabled={busy}
                onClick={() => void act(() => api.tasks.update(x.id, linkPayload(null)))}
              />
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-muted rtl:-scale-x-100" />
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <Input
          aria-label={t("link.addTask")}
          placeholder={t("link.addPlaceholder")}
          dir="auto"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={busy || !title.trim()}>
          <Plus aria-hidden="true" className="size-4" />
          {t("link.add")}
        </Button>
      </form>
      {linking ? (
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label={t("link.linkTaskTitle")} value={pickId} onChange={(e) => setPickId(e.target.value)} className="min-w-0 flex-1">
            <option value="">{free.length ? t("link.linkTaskTitle") : t("link.noOpenTasks")}</option>
            {free.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={busy || !pickId} onClick={linkExisting}>
            {t("link.link")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setLinking(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => setLinking(true)}>
          <Link2 aria-hidden="true" className="size-4" />
          {t("link.linkTask")}
        </Button>
      )}
      {error ? <InlineError>{error}</InlineError> : null}
      <TaskDialog
        open={open !== null}
        task={open}
        onClose={() => setOpen(null)}
        onSaved={() => {
          setOpen(null);
          linked.reload();
          onChanged();
        }}
      />
    </section>
  );
}
