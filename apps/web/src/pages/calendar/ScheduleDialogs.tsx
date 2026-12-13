import { ApiError, api, type EventOut, type SessionOut, type TaskOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Select } from "@time-manger/ui";
import { Lock, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { LinkedTasksPrompt, type LinkedChoice } from "../../components/LinkedTasksPrompt";
import { openLinkedCount } from "../../data/links";
import { RemindersEditor } from "../../components/RemindersEditor";
import { useCategories } from "../../data/categories";
import { usePrefs } from "../../data/prefs";
import { errorMessage, validationMessages } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { conflictsOf, type ConflictInfo } from "../../lib/conflicts";
import { buildRule, parseRule, weekdayOf, WEEKDAYS, type RepeatFreq, type Weekday } from "../../lib/eventRepeat";
import { localInputToIso, parseLocalInput } from "../../lib/tz";
import { GetReady } from "./GetReady";

export function ConflictList({ conflicts }: { conflicts: ConflictInfo[] }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (
    <div role="alert" className="space-y-2 rounded-md border border-status-missed bg-status-missed-soft p-3 text-sm text-status-missed">
      <p className="flex items-center gap-2 font-semibold">
        <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        {t("calendar.conflictTitle")}
      </p>
      <ul className="space-y-1" aria-label={t("calendar.conflictTitle")}>
        {conflicts.map((c) => (
          <li key={`${c.kind}-${c.id}`} data-testid="conflict-item">
            <span dir="auto" className="font-medium">
              {c.title}
            </span>{" "}
            · {fmt.day(c.start_at)} {fmt.timeRange(c.start_at, c.end_at)}
            {c.is_fixed ? (
              <span className="ms-2 inline-flex items-center gap-1 font-medium">
                <Lock aria-hidden="true" className="size-3.5" />
                {t("calendar.fixedItem")}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Conflict prompt for drag/resize and keyboard moves. */
export function ConflictDialog({
  conflicts,
  onAnyway,
  onCancel,
}: {
  conflicts: ConflictInfo[] | null;
  onAnyway: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={conflicts !== null}
      onClose={onCancel}
      title={t("calendar.conflictDialogTitle")}
      description={t("calendar.conflictText")}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {t("calendar.revert")}
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void Promise.resolve(onAnyway()).finally(() => setBusy(false));
            }}
          >
            {t("calendar.scheduleAnyway")}
          </Button>
        </>
      }
    >
      {conflicts ? <ConflictList conflicts={conflicts} /> : null}
    </Dialog>
  );
}

function nextHourInput(tz: string): string {
  const now = Date.now() + 3600_000;
  const rounded = new Date(Math.floor(now / 3600_000) * 3600_000);
  const wall = new Date(rounded.getTime() + 0);
  // Render in the preference zone through Intl-free math: reuse localInputToIso's inverse.
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" });
  return f.format(wall).replace(" ", "T");
}

function addMinutesInput(value: string, minutes: number, tz: string): string {
  const iso = localInputToIso(value, tz);
  if (!iso) return value;
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" });
  return f.format(new Date(Date.parse(iso) + minutes * 60000)).replace(" ", "T");
}

export interface SessionDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (s: SessionOut) => void;
  /** Prefill from a free slot (ISO strings). */
  prefill?: { start: string; end: string } | null;
}

export function SessionDialog(props: SessionDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  // The form remounts on every opening so its fields always start from the defaults.
  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("calendar.newSession")} description={t("calendar.newSessionText", { tz: timeZone })}>
      {props.open ? <SessionForm {...props} /> : null}
    </Dialog>
  );
}

function zonedInput(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, dateStyle: "short", timeStyle: "short" }).format(new Date(iso)).replace(" ", "T");
}

function SessionForm({ onClose, onCreated, prefill }: SessionDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [tasks, setTasks] = useState<TaskOut[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [taskId, setTaskId] = useState("");
  const [start, setStart] = useState(() => (prefill ? zonedInput(prefill.start, timeZone) : nextHourInput(timeZone)));
  const [end, setEnd] = useState(() =>
    prefill ? zonedInput(prefill.end, timeZone) : addMinutesInput(nextHourInput(timeZone), 60, timeZone),
  );
  const [error, setError] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<ConflictInfo[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    api.tasks
      .list()
      .then((r) => {
        if (!live) return;
        const open = r.items.filter((x) => x.status !== "completed" && x.status !== "canceled");
        setTasks(open);
        setTaskId((cur) => cur || open[0]?.id || "");
      })
      .catch((e: unknown) => live && setLoadError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, []);

  async function submit(allow: boolean) {
    const startIso = localInputToIso(start, timeZone);
    const endIso = localInputToIso(end, timeZone);
    setError([]);
    if (!taskId) return setError([t("calendar.form.errTask")]);
    if (!startIso || !endIso) return setError([t("calendar.form.errDates")]);
    if (Date.parse(endIso) <= Date.parse(startIso)) return setError([t("calendar.form.errOrder")]);
    setBusy(true);
    try {
      const s = await api.sessions.create({ task_id: taskId, start_at: startIso, end_at: endIso, allow_conflict: allow });
      onCreated(s);
    } catch (e) {
      const c = conflictsOf(e);
      if (c) setConflicts(c);
      else setError(e instanceof ApiError && e.code === "validation_error" ? validationMessages(e) : [errorMessage(e)]);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(false);
  }

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <Field id="ses-task" label={t("calendar.form.task")}>
          <Select id="ses-task" value={taskId} onChange={(e) => setTaskId(e.target.value)}>
            {(tasks ?? []).length === 0 ? <option value="">{t("calendar.form.noTasks")}</option> : null}
            {(tasks ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ses-start" label={t("calendar.form.start")}>
            <Input id="ses-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field id="ses-end" label={t("calendar.form.end")}>
            <Input id="ses-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        {loadError ? <InlineError>{loadError}</InlineError> : null}
        {error.length > 0 ? <InlineError>{error.join(" ")}</InlineError> : null}
        {conflicts ? <ConflictList conflicts={conflicts} /> : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          {conflicts ? (
            <Button disabled={busy} onClick={() => void submit(true)}>
              {t("calendar.scheduleAnyway")}
            </Button>
          ) : (
            <Button type="submit" disabled={busy}>
              {t("common.save")}
            </Button>
          )}
        </div>
      </form>
    </>
  );
}

export interface EventDialogProps {
  open: boolean;
  onClose: () => void;
  /** Saved: the created event when creating. */
  onCreated: (created?: EventOut) => void;
  /** Title for a new event (e.g. "New event for this task"). */
  prefillTitle?: string;
  /** Edit mode: the occurrence that was clicked (a repeating event's checklist is per occurrence). */
  occurrence?: { start_at: string; end_at: string } | null;
  /** Edit mode: linked tasks changed (refresh the calendar badges). */
  onLinkedChanged?: () => void;
  /** Start/end instants (ISO) of the clicked calendar cell; `allDay` for day cells. */
  prefill?: { start: string; end: string; allDay?: boolean } | null;
  /** An existing event to edit; the dialog then saves changes instead of creating. */
  editing?: EventOut | null;
  /** Edit mode only: the event is canceled (shows "Undo cancel" instead of "Cancel event"). */
  canceled?: boolean;
  onToggleCancel?: () => void;
  onDelete?: () => void;
}

export function EventDialog(props: EventDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  return (
    <Dialog open={props.open} onClose={props.onClose} title={props.editing ? t("calendar.editEvent") : t("calendar.newEvent")} description={t("calendar.newEventText", { tz: timeZone })}>
      {props.open ? <EventForm {...props} /> : null}
    </Dialog>
  );
}

function EventForm({ onClose, onCreated, prefill, prefillTitle, editing, occurrence, onLinkedChanged, canceled, onToggleCancel, onDelete }: EventDialogProps) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [title, setTitle] = useState(editing?.title ?? prefillTitle ?? "");
  const [movePrompt, setMovePrompt] = useState<{ count: number; allow: boolean } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  // The browser focuses the first field when the dialog opens; with the checklist above the form
  // that would be its "New to-do" box. Keep the focus on the title, as before.
  useEffect(() => {
    if (!editing) return;
    const id = requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [editing]);
  const [linkedChoice, setLinkedChoice] = useState<LinkedChoice | null>(null);
  const [start, setStart] = useState(() =>
    editing ? zonedInput(editing.start_at, timeZone) : prefill ? zonedInput(prefill.start, timeZone) : nextHourInput(timeZone),
  );
  const [end, setEnd] = useState(() =>
    editing
      ? // an all-day event ends at midnight of the next day; the form shows the last day itself
        zonedInput(editing.all_day ? new Date(Date.parse(editing.end_at) - 86_400_000).toISOString() : editing.end_at, timeZone)
      : prefill
        ? zonedInput(prefill.end, timeZone)
        : addMinutesInput(nextHourInput(timeZone), 60, timeZone),
  );
  const [allDay, setAllDay] = useState(() => (editing ? editing.all_day : prefill?.allDay === true));
  const [fixed, setFixed] = useState(editing?.is_fixed ?? true);
  const [location, setLocation] = useState(editing?.location ?? "");
  const [categoryId, setCategoryId] = useState(editing?.category_id ?? "");
  const { categories } = useCategories();
  const [error, setError] = useState<string[]>([]);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [conflicts, setConflicts] = useState<ConflictInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const initialRepeat = parseRule(editing?.recurrence_rule, timeZone);
  const [freq, setFreq] = useState<RepeatFreq>(initialRepeat.freq);
  const [days, setDays] = useState<Weekday[]>(initialRepeat.days);
  const [until, setUntil] = useState(initialRepeat.until);
  const { i18n } = useTranslation();
  const dayName = (d: Weekday) =>
    new Intl.DateTimeFormat(i18n.language === "he" ? "he-IL" : i18n.language, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 5 + WEEKDAYS.indexOf(d))));
  const shownDays = days;
  const toggleDay = (d: Weekday) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d]);
  const changeFreq = (f: RepeatFreq) => {
    setFreq(f);
    if (f === "weekly" && days.length === 0) setDays([weekdayOf(start)]); // start with the chosen day
  };

  async function submit(allow: boolean, choice: LinkedChoice | null = linkedChoice) {
    setError([]);
    setTitleError(undefined);
    if (!title.trim()) return setTitleError(t("tasks.form.errTitleRequired"));
    let startIso: string | null;
    let endIso: string | null;
    if (allDay) {
      // All-day: inclusive dates, stored as midnight to midnight in the preference zone.
      const endDay = parseLocalInput(`${end.slice(0, 10)}T00:00`);
      startIso = localInputToIso(`${start.slice(0, 10)}T00:00`, timeZone);
      endIso = endDay ? localInputToIso(`${new Date(endDay.getTime() + 86400000).toISOString().slice(0, 10)}T00:00`, timeZone) : null;
    } else {
      startIso = localInputToIso(start, timeZone);
      endIso = localInputToIso(end, timeZone);
    }
    if (!startIso || !endIso) return setError([t("calendar.form.errDates")]);
    if (Date.parse(endIso) <= Date.parse(startIso)) return setError([t("calendar.form.errOrder")]);
    setBusy(true);
    try {
      const body = {
        title: title.trim(),
        start_at: startIso,
        end_at: endIso,
        all_day: allDay,
        is_fixed: fixed,
        location: location.trim() || null,
        recurrence_rule: buildRule({ freq, days, until }, start, timeZone),
        // Choosing "No category" on an event that had one clears it (leaving the field out kept it).
        ...(categoryId ? { category_id: categoryId } : editing?.category_id ? { category_id: null } : {}),
        allow_conflict: allow,
      };
      if (editing) {
        // Moving an event with open linked tasks asks what happens to their deadlines first.
        if (!choice && Date.parse(startIso) !== Date.parse(editing.start_at)) {
          const count = await openLinkedCount(editing.id);
          if (count > 0) {
            setMovePrompt({ count, allow });
            return;
          }
        }
        await api.events.update(editing.id, { ...body, ...(choice ? { linked_tasks: choice } : {}) });
        onCreated();
      } else onCreated(await api.events.create(body));
    } catch (e) {
      const c = conflictsOf(e);
      if (c) setConflicts(c);
      else setError(e instanceof ApiError && e.code === "validation_error" ? validationMessages(e) : [errorMessage(e)]);
    } finally {
      setBusy(false);
    }
  }

  const dateType = allDay ? "date" : "datetime-local";
  const val = (v: string) => (allDay ? v.slice(0, 10) : v);
  const setVal = (setter: (s: string) => void) => (v: string) => setter(allDay ? `${v}T00:00` : v);

  return (
    <>
      {editing ? (
        <div className="mb-4">
          <GetReady
            event={{
              id: editing.id,
              title: editing.title,
              start_at: occurrence?.start_at ?? editing.start_at,
              end_at: occurrence?.end_at ?? editing.end_at,
              all_day: editing.all_day,
              is_recurring: !!editing.recurrence_rule,
              category_id: editing.category_id,
            }}
            seriesStart={editing.start_at}
            onChanged={() => onLinkedChanged?.()}
          />
        </div>
      ) : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(false);
        }}
        className="space-y-3"
        noValidate
      >
        <Field id="ev-title" label={t("tasks.form.title")} error={titleError}>
          <Input id="ev-title" ref={titleRef} dir="auto" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-accent" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            {t("calendar.form.allDay")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="size-4 accent-accent" checked={fixed} onChange={(e) => setFixed(e.target.checked)} />
            {t("calendar.form.fixed")}
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ev-start" label={t("calendar.form.start")}>
            <Input id="ev-start" type={dateType} value={val(start)} onChange={(e) => setVal(setStart)(e.target.value)} />
          </Field>
          <Field id="ev-end" label={t("calendar.form.end")}>
            <Input id="ev-end" type={dateType} value={val(end)} onChange={(e) => setVal(setEnd)(e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ev-repeat" label={t("calendar.repeat.label")}>
            <Select id="ev-repeat" value={freq} onChange={(e) => changeFreq(e.target.value as RepeatFreq)}>
              {(["none", "daily", "weekly", "monthly", "yearly"] as const).map((f) => (
                <option key={f} value={f}>
                  {t(`calendar.repeat.${f}`)}
                </option>
              ))}
            </Select>
          </Field>
          {freq !== "none" ? (
            <Field id="ev-until" label={t("calendar.repeat.until")} hint={t("calendar.repeat.untilHint")}>
              <Input id="ev-until" type="date" value={until} min={start.slice(0, 10)} onChange={(e) => setUntil(e.target.value)} />
            </Field>
          ) : null}
        </div>
        {freq === "weekly" ? (
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{t("calendar.repeat.on")}</legend>
            <div className="flex flex-wrap gap-1.5" data-testid="repeat-days">
              {WEEKDAYS.map((d) => (
                <Button key={d} type="button" size="sm" variant={shownDays.includes(d) ? "primary" : "secondary"} aria-pressed={shownDays.includes(d)} onClick={() => toggleDay(d)}>
                  {dayName(d)}
                </Button>
              ))}
            </div>
          </fieldset>
        ) : null}
        <Field id="ev-location" label={t("calendar.form.location")}>
          <Input id="ev-location" dir="auto" value={location} onChange={(e) => setLocation(e.target.value)} />
        </Field>
        <Field id="ev-category" label={t("tasks.category")}>
          <Select id="ev-category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t("categories.noneOption")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        {error.length > 0 ? <InlineError>{error.join(" ")}</InlineError> : null}
        {conflicts ? <ConflictList conflicts={conflicts} /> : null}
        {editing && canceled ? (
          <p role="status" className="rounded-md border border-subtle bg-canvas p-2 text-sm font-medium">
            {t("calendar.canceledNote")}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
          {editing ? (
            <div className="me-auto flex flex-wrap gap-2">
              <Button variant="secondary" onClick={onToggleCancel}>
                {canceled ? t("calendar.undoCancel") : t("calendar.cancelEvent")}
              </Button>
              <Button variant="ghost" onClick={onDelete}>
                {t("common.delete")}
              </Button>
            </div>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          {conflicts ? (
            <Button disabled={busy} onClick={() => void submit(true)}>
              {t("calendar.scheduleAnyway")}
            </Button>
          ) : (
            <Button type="submit" disabled={busy}>
              {t("common.save")}
            </Button>
          )}
        </div>
      </form>
      {editing ? (
        <div className="mt-4 border-t border-subtle pt-4">
          <RemindersEditor targetType="event" targetId={editing.id} />
        </div>
      ) : null}
      <LinkedTasksPrompt
        prompt={movePrompt ? { mode: "move", title: title.trim(), count: movePrompt.count } : null}
        onCancel={() => setMovePrompt(null)}
        onChoose={async (c) => {
          const allow = movePrompt?.allow ?? false;
          setMovePrompt(null);
          setLinkedChoice(c);
          await submit(allow, c);
        }}
      />
    </>
  );
}
