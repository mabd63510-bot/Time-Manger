import { ApiError, api, type TaskOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Select, Textarea } from "@time-manger/ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { describedBy } from "../../lib/aria";
import { usePrefs } from "../../data/prefs";
import { errorMessage, validationMessages } from "../../data/useResource";
import {
  buildTaskPayload,
  emptyTaskForm,
  taskToForm,
  validateTaskForm,
  type FormErrors,
  type RecurrencePreset,
  type TaskFormValues,
} from "../../lib/taskForm";

const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const PRESETS: RecurrencePreset[] = ["none", "daily", "weekly", "monthly", "custom"];
const SUGGESTED_CATEGORIES = ["study", "work", "personal", "health"];

export interface TaskDialogProps {
  open: boolean;
  /** Task to edit; null/undefined creates a new one. */
  task?: TaskOut | null;
  /** Create as a subtask of this task. */
  parentId?: string | null;
  categories: string[];
  onClose: () => void;
  onSaved: (task: TaskOut) => void;
}

export function TaskDialog(props: TaskDialogProps) {
  // The inner form remounts for every opening, so its state always starts from the task.
  return (
    <TaskDialogShell {...props}>
      {props.open ? <TaskForm key={props.task?.id ?? "new"} {...props} /> : null}
    </TaskDialogShell>
  );
}

function TaskDialogShell({ open, task, parentId, onClose, children }: TaskDialogProps & { children: ReactNode }) {
  const { t } = useTranslation();
  const title = task ? t("tasks.form.editTitle") : parentId ? t("tasks.form.newSubtaskTitle") : t("tasks.form.newTitle");
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {children}
    </Dialog>
  );
}

function TaskForm({ task, parentId, categories, onClose, onSaved }: TaskDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [values, setValues] = useState<TaskFormValues>(() => (task ? taskToForm(task, timeZone) : emptyTaskForm));
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [recurrenceServerError, setRecurrenceServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof TaskFormValues>(k: K, v: TaskFormValues[K]) => setValues((x) => ({ ...x, [k]: v }));
  const err = (k: keyof FormErrors) => (errors[k] ? t(errors[k]!) : undefined);
  const allCategories = [...new Set([...SUGGESTED_CATEGORIES, ...categories])];

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validateTaskForm(values);
    setErrors(found);
    setServerErrors([]);
    setRecurrenceServerError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const payload = buildTaskPayload(values, timeZone);
      const saved = task
        ? await api.tasks.update(task.id, payload)
        : parentId
          ? await api.tasks.createSubtask(parentId, payload)
          : await api.tasks.create(payload);
      onSaved(saved);
    } catch (ex) {
      if (ex instanceof ApiError && ex.code === "invalid_recurrence") setRecurrenceServerError(ex.message);
      else if (ex instanceof ApiError && ex.code === "validation_error") setServerErrors(validationMessages(ex));
      else setServerErrors([errorMessage(ex)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="space-y-3">
      <Field id="task-title" label={t("tasks.form.title")} error={err("title")}>
        <Input
          id="task-title"
          dir="auto"
          autoFocus
          value={values.title}
          aria-invalid={!!errors.title}
          aria-describedby={describedBy("task-title", err("title"))}
          onChange={(e) => set("title", e.target.value)}
        />
      </Field>
      <Field id="task-desc" label={t("tasks.form.description")} error={err("description")}>
        <Textarea id="task-desc" dir="auto" value={values.description} onChange={(e) => set("description", e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="task-kind" label={t("tasks.form.kind")}>
          <Select id="task-kind" value={values.kind} onChange={(e) => set("kind", e.target.value as TaskFormValues["kind"])}>
            <option value="task">{t("kind.task")}</option>
            <option value="assignment">{t("kind.assignment")}</option>
          </Select>
        </Field>
        <Field id="task-priority" label={t("tasks.priority")}>
          <Select
            id="task-priority"
            value={values.priority}
            onChange={(e) => set("priority", e.target.value as TaskFormValues["priority"])}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="task-category" label={t("tasks.category")} error={err("category")}>
          <Input
            id="task-category"
            dir="auto"
            list="task-category-list"
            value={values.category}
            onChange={(e) => set("category", e.target.value)}
          />
          <datalist id="task-category-list">
            {allCategories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field id="task-estimate" label={t("tasks.form.estimate")} error={err("estimatedMinutes")}>
          <Input
            id="task-estimate"
            inputMode="numeric"
            value={values.estimatedMinutes}
            aria-invalid={!!errors.estimatedMinutes}
            aria-describedby={describedBy("task-estimate", err("estimatedMinutes"))}
            onChange={(e) => set("estimatedMinutes", e.target.value)}
          />
        </Field>
      </div>
      <Field id="task-deadline" label={t("tasks.due")} error={err("deadline")} hint={t("tasks.form.deadlineHint", { tz: timeZone })}>
        <Input
          id="task-deadline"
          type="datetime-local"
          value={values.deadline}
          aria-describedby={describedBy("task-deadline", err("deadline"), "x")}
          onChange={(e) => set("deadline", e.target.value)}
        />
      </Field>
      <Field id="task-recurrence" label={t("tasks.form.recurrence")} error={err("recurrence") ?? recurrenceServerError ?? undefined}>
        <Select
          id="task-recurrence"
          value={values.recurrence}
          onChange={(e) => set("recurrence", e.target.value as RecurrencePreset)}
        >
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(`tasks.recurrence.${p}`)}
            </option>
          ))}
        </Select>
      </Field>
      {values.recurrence === "custom" ? (
        <Field
          id="task-rrule"
          label={t("tasks.form.customRule")}
          hint={t("tasks.form.customRuleHint")}
          error={err("customRule")}
        >
          <Input
            id="task-rrule"
            dir="ltr"
            value={values.customRule}
            placeholder="FREQ=WEEKLY;BYDAY=MO,WE"
            aria-invalid={!!errors.customRule}
            aria-describedby={describedBy("task-rrule", err("customRule"), "x")}
            onChange={(e) => set("customRule", e.target.value)}
          />
        </Field>
      ) : null}
      {serverErrors.length > 0 ? (
        <InlineError>
          {serverErrors.map((m) => (
            <span key={m} className="block">
              {m}
            </span>
          ))}
        </InlineError>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
