import { ApiError, api, type TaskOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Select, Textarea } from "@time-manger/ui";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { describedBy } from "../../lib/aria";
import { CalendarDays, Link2, Pencil, Unlink } from "lucide-react";
import { EventPicker } from "../../components/EventPicker";
import { useCategories } from "../../data/categories";
import { usePrefs } from "../../data/prefs";
import { errorMessage, validationMessages } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { DEADLINE_CHOICES, DEFAULT_LINK_PREFS, REMIND_OPTIONS, choiceForDeadline, choiceOf, deadlineFor, type LinkedEvent } from "../../lib/eventLink";
import { isoToLocalInput, localInputToIso } from "../../lib/tz";
import {
  buildTaskPayload,
  deadlineChipValue,
  type DeadlineChip,
  emptyTaskForm,
  taskToForm,
  validateTaskForm,
  type FormErrors,
  type RecurrencePreset,
  type TaskFormValues,
} from "../../lib/taskForm";

const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const PRESETS: RecurrencePreset[] = ["none", "daily", "weekly", "monthly", "custom"];

export interface TaskDialogProps {
  open: boolean;
  /** Task to edit; null/undefined creates a new one. */
  task?: TaskOut | null;
  /** Create as a subtask of this task. */
  parentId?: string | null;
  onClose: () => void;
  /** `keepOpen` is true for "Save and add another": refresh the list but leave the dialog open. */
  onSaved: (task: TaskOut, keepOpen?: boolean) => void;
}

const CHIPS: DeadlineChip[] = ["today", "tomorrow", "nextWeek"];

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

function TaskForm({ task, parentId, onClose, onSaved }: TaskDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [values, setValues] = useState<TaskFormValues>(() => (task ? taskToForm(task, timeZone) : emptyTaskForm));
  const [errors, setErrors] = useState<FormErrors>({});
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [recurrenceServerError, setRecurrenceServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(() => !!task?.deadline_at);
  const titleRef = useRef<HTMLInputElement>(null);
  const creating = !task;
  const chipValue = (c: DeadlineChip) => deadlineChipValue(c, new Date(), timeZone);

  const set = <K extends keyof TaskFormValues>(k: K, v: TaskFormValues[K]) => setValues((x) => ({ ...x, [k]: v }));
  const err = (k: keyof FormErrors) => (errors[k] ? t(errors[k]!) : undefined);
  const { categories } = useCategories();
  const fmt = useFormat();
  const { prefs } = usePrefs();
  const [pickerOpen, setPickerOpen] = useState(false);
  const initialChoice = task?.event ? choiceForDeadline(task.event, task.deadline_at) : null;
  const prefChoice = choiceOf(prefs?.link_deadline_anchor ?? "end", prefs?.link_deadline_minutes ?? 0);
  const [deadlineLinked, setDeadlineLinked] = useState(initialChoice !== null);
  const [deadlineChoice, setDeadlineChoice] = useState<string>(initialChoice ?? prefChoice);
  const eventCategory = categories.find((c) => c.id === values.event?.category_id)?.name;

  /** Deadline from the choice: when the linked event ends, or some time before it starts. */
  function applyDeadline(choice: string, ev = values.event) {
    if (!ev) return;
    set("deadline", isoToLocalInput(deadlineFor(ev, choice), timeZone));
    setPicking(true);
  }

  /** A new link applies the user's link settings: deadline before the event, reminder, the event's category. */
  function pick(ev: LinkedEvent) {
    setPickerOpen(false);
    const p = prefs ?? DEFAULT_LINK_PREFS;
    setValues((x) => ({
      ...x,
      event: ev,
      eventRemind: p.link_remind,
      eventRemindMinutes: p.link_remind_minutes,
      ...(p.link_take_category && ev.category_id ? { categoryId: ev.category_id, category: "" } : {}),
    }));
    const choice = choiceOf(p.link_deadline_anchor, p.link_deadline_minutes);
    setDeadlineLinked(p.link_deadline_before_event);
    setDeadlineChoice(choice);
    if (p.link_deadline_before_event) applyDeadline(choice, ev);
  }

  async function submit(e: FormEvent, again = false) {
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
      if (again) {
        onSaved(saved, true);
        setValues(emptyTaskForm);
        setPicking(false);
        titleRef.current?.focus();
      } else onSaved(saved);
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
          ref={titleRef}
          dir="auto"
          autoFocus
          value={values.title}
          aria-invalid={!!errors.title}
          aria-describedby={describedBy("task-title", err("title"))}
          onChange={(e) => set("title", e.target.value)}
        />
      </Field>
      <div className="space-y-1">
        <p id="task-chips-label" className="text-sm font-medium">
          {t("tasks.form.whenDue")}
        </p>
        <div role="group" aria-labelledby="task-chips-label" className="flex flex-wrap gap-2">
          {CHIPS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={values.deadline === chipValue(c)}
              className="h-9 rounded-full border border-strong px-3 text-sm text-ink hover:bg-accent-soft aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              onClick={() => set("deadline", values.deadline === chipValue(c) ? "" : chipValue(c))}
            >
              {t(`tasks.form.chip.${c}`)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={picking}
            className="h-9 rounded-full border border-strong px-3 text-sm text-ink hover:bg-accent-soft aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={() => setPicking((p) => !p)}
          >
            {t("tasks.form.chip.pick")}
          </button>
        </div>
      </div>
      {picking ? (
        <Field id="task-deadline" label={t("tasks.due")} error={err("deadline")} hint={t("tasks.form.deadlineHint", { tz: timeZone })}>
          <Input
            id="task-deadline"
            type="datetime-local"
            value={values.deadline}
            aria-describedby={describedBy("task-deadline", err("deadline"), "x")}
            onChange={(e) => set("deadline", e.target.value)}
          />
        </Field>
      ) : null}
      <div className="space-y-2" data-testid="task-event-link">
        {values.event ? (
          <>
            <p className="text-sm font-medium">{t("link.linkedEvent")}</p>
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-accent bg-accent-soft p-3">
              <CalendarDays aria-hidden="true" className="size-5 shrink-0 text-accent" />
              <div className="min-w-[10rem] flex-1">
                <p dir="auto" className="truncate text-sm font-semibold">
                  {values.event.title}
                </p>
                <p className="text-xs text-ink-muted">
                  <bdi>{fmt.day(values.event.start_at)}</bdi> ·{" "}
                  <bdi>{values.event.all_day ? t("calendar.allDay") : fmt.timeRange(values.event.start_at, values.event.end_at)}</bdi>
                  {values.event.status === "canceled" ? <> · {t("link.canceled")}</> : null}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPickerOpen(true)}>
                  <Pencil aria-hidden="true" className="size-4" />
                  {t("link.change")}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => set("event", null)}>
                  <Unlink aria-hidden="true" className="size-4" />
                  {t("link.unlink")}
                </Button>
              </div>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    checked={deadlineLinked}
                    onChange={(e) => {
                      setDeadlineLinked(e.target.checked);
                      if (e.target.checked) applyDeadline(deadlineChoice);
                    }}
                  />
                  {t("link.deadlineBefore")}
                </label>
                <Select
                  aria-label={t("link.deadlineBefore")}
                  className="h-8 w-auto py-0 text-sm"
                  value={deadlineChoice}
                  disabled={!deadlineLinked}
                  onChange={(e) => {
                    setDeadlineChoice(e.target.value);
                    applyDeadline(e.target.value);
                  }}
                >
                  {DEADLINE_CHOICES.map((c) => (
                    <option key={c} value={c}>
                      {t(`link.due.${c}`)}
                    </option>
                  ))}
                </Select>
                {deadlineLinked && values.deadline ? (
                  <span className="text-xs text-ink-muted">
                    <bdi>{t("link.dueAt", { when: fmt.dayTime(localInputToIso(values.deadline, timeZone) ?? values.event.start_at) })}</bdi>
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-accent" checked={values.eventRemind} onChange={(e) => set("eventRemind", e.target.checked)} />
                  {t("link.remindIfNotDone")}
                </label>
                <Select
                  aria-label={t("link.remindIfNotDone")}
                  className="h-8 w-auto py-0 text-sm"
                  value={String(values.eventRemindMinutes)}
                  disabled={!values.eventRemind}
                  onChange={(e) => set("eventRemindMinutes", Number(e.target.value))}
                >
                  {[...new Set([...REMIND_OPTIONS, values.eventRemindMinutes])].sort((a, b) => a - b).map((m) => (
                    <option key={m} value={m}>
                      {(REMIND_OPTIONS as readonly number[]).includes(m) ? t(`link.before.m${m}`) : t("reminders.offset.before", { minutes: m })}
                    </option>
                  ))}
                </Select>
              </div>
              {values.event.category_id ? (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    checked={values.categoryId === values.event.category_id}
                    onChange={(e) => setValues((x) => ({ ...x, categoryId: e.target.checked ? (x.event?.category_id ?? "") : "", category: "" }))}
                  />
                  {t("link.takeCategory")}
                  {eventCategory ? <span className="text-ink-muted">({eventCategory})</span> : null}
                </label>
              ) : null}
            </div>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setPickerOpen(true)}>
            <Link2 aria-hidden="true" className="size-4" />
            {t("link.linkToEvent")}
          </Button>
        )}
      </div>
      <EventPicker open={pickerOpen} current={values.event} newEventTitle={values.title.trim()} onClose={() => setPickerOpen(false)} onPick={pick} />
      <details className="rounded-md border border-subtle p-3" open={!creating}>
        <summary className="cursor-pointer text-sm font-medium">{t("tasks.form.moreOptions")}</summary>
        <div className="mt-3 space-y-3">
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
        <Field id="task-category" label={t("tasks.category")} error={err("category")} hint={values.category && !values.categoryId ? t("tasks.legacyCategory", { name: values.category }) : undefined}>
          <Select id="task-category" value={values.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
            <option value="">{t("categories.noneOption")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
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
        </div>
      </details>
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
        {creating && !parentId ? (
          <Button variant="secondary" disabled={busy} onClick={(e) => void submit(e, true)}>
            {t("tasks.form.saveAnother")}
          </Button>
        ) : null}
        <Button type="submit" disabled={busy}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
