import { ApiError, api, TaskStatusValues, type TaskOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, EmptyState, Label, PageHeader, Select } from "@time-manger/ui";
import { ListChecks, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, ErrorState, InlineError } from "../components/common";
import { errorMessage, useResource } from "../data/useResource";
import { TaskCard } from "./tasks/TaskCard";
import { SuggestDialog } from "./tasks/SuggestDialog";
import { TaskDialog } from "./tasks/TaskDialog";

const PRIORITIES = ["urgent", "high", "medium", "low"] as const;

export function TasksPage() {
  const { t } = useTranslation();
  const tasks = useResource(() => api.tasks.list(), []);
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [deadline, setDeadline] = useState("all");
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

  const shown = useMemo(() => {
    const now = Date.now();
    const week = now + 7 * 86400000;
    const due = (x: TaskOut) => (x.deadline_at ? Date.parse(x.deadline_at) : null);
    return top
      .filter((x) => status === "all" || x.status === status)
      .filter((x) => priority === "all" || x.priority === priority)
      .filter((x) => category === "all" || x.category === category)
      .filter((x) => {
        const d = due(x);
        if (deadline === "none") return d === null;
        if (deadline === "overdue") return d !== null && d < now && x.status !== "completed" && x.status !== "canceled";
        if (deadline === "week") return d !== null && d >= now && d <= week;
        if (deadline === "later") return d !== null && d > week;
        return true;
      })
      .sort((a, b) => (a.deadline_at ?? "9999").localeCompare(b.deadline_at ?? "9999"));
  }, [top, status, priority, category, deadline]);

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
    { id: "f-status", label: t("tasks.status"), value: status, set: setStatus, options: [...TaskStatusValues].map((s) => [s, t(`status.${s}`)] as const) },
    { id: "f-priority", label: t("tasks.priority"), value: priority, set: setPriority, options: PRIORITIES.map((p) => [p, t(`priority.${p}`)] as const) },
    { id: "f-category", label: t("tasks.category"), value: category, set: setCategory, options: categories.map((c) => [c, t(`category.${c}`, { defaultValue: c })] as const) },
    {
      id: "f-deadline",
      label: t("tasks.due"),
      value: deadline,
      set: setDeadline,
      options: ["overdue", "week", "later", "none"].map((d) => [d, t(`deadlineFilter.${d}`)] as const),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("tasks.intro")}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" className="size-4" />
            {t("tasks.new")}
          </Button>
        }
      />

      <Card>
        <CardTitle as="h2">{t("tasks.filters")}</CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
      ) : shown.length === 0 ? (
        top.length === 0 ? (
          <EmptyState
            icon={<ListChecks className="size-8" />}
            title={t("tasks.noneTitle")}
            description={t("tasks.noneText")}
            action={<Button onClick={() => setCreating(true)}>{t("tasks.new")}</Button>}
          />
        ) : (
          <EmptyState icon={<ListChecks className="size-8" />} title={t("tasks.emptyTitle")} description={t("tasks.emptyText")} />
        )
      ) : (
        <ul className="space-y-3" aria-label={t("nav.tasks")}>
          {shown.map((x) => (
            <li key={x.id}>
              <TaskCard task={x} onChanged={changed} onEdit={setEditing} onDelete={setDeleting} onSuggest={setSuggesting} />
            </li>
          ))}
        </ul>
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
