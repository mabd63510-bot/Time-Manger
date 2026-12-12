import type { DateSelectArg, DatesSetArg, EventContentArg, EventMountArg } from "@fullcalendar/core";
import arLocale from "@fullcalendar/core/locales/ar";
import heLocale from "@fullcalendar/core/locales/he";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin, { type EventResizeDoneArg } from "@fullcalendar/interaction";
import type { EventDropArg } from "@fullcalendar/core";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { api, type CalendarItem, type EventOut, type SessionStatus } from "@time-manger/contracts";
import { Button, Card, Dialog, IconButton, PageHeader, SegmentedControl, statusIcons } from "@time-manger/ui";
import { CalendarPlus, ChevronLeft, ChevronRight, Flag, Plus } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppStatusBadge } from "../components/AppStatusBadge";
import { ConfirmDialog, ErrorState, InlineError } from "../components/common";
import { RemindersEditor } from "../components/RemindersEditor";
import { usePrefs } from "../data/prefs";
import { errorMessage, useResource } from "../data/useResource";
import { intlLocale, isLocale, localeDir } from "../i18n";
import { useFormat } from "../i18n/useFormat";
import { SESSION_ACTIONS, slotRange, toFcEvents, type FcEventInput } from "../lib/calendarModel";
import { calendarStatusClass, statusLabelKey, toStatusKey } from "../lib/status";
import { instantToWall, wallToInstant } from "../lib/tz";
import { ConflictDialog, EventDialog, SessionDialog } from "./calendar/ScheduleDialogs";
import { conflictsOf, type ConflictInfo } from "../lib/conflicts";

type View = "timeGridDay" | "timeGridWeek" | "dayGridMonth" | "listWeek";
type Slot = 15 | 30 | 60;

const FIRST_DAY = { sunday: 0, monday: 1, saturday: 6 } as const;

interface PendingConflict {
  conflicts: ConflictInfo[];
  apply: () => Promise<void>;
  cancel: () => void;
}

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const { prefs, timeZone } = usePrefs();
  const locale = isLocale(i18n.language) ? i18n.language : "en";
  const calRef = useRef<FullCalendar>(null);
  const [view, setView] = useState<View>(() =>
    // Phone: a list reads well on a narrow screen; the day/month grids cut event names off.
    window.matchMedia("(max-width: 767px)").matches ? "listWeek" : "timeGridWeek",
  );
  const slot: Slot = prefs?.default_slot_minutes ?? 30;
  const drag = true; // drag and resize are always on; the pop-up edits exact times
  const [title, setTitle] = useState("");
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [selectedKey, setSelectedKey] = useState("");
  const [sessionOpen, setSessionOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ start: string; end: string } | null>(null);
  const [eventOpen, setEventOpen] = useState(false);
  const [eventPrefill, setEventPrefill] = useState<{ start: string; end: string; allDay?: boolean } | null>(null);
  const [pending, setPending] = useState<PendingConflict | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editing, setEditing] = useState<EventOut | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);

  const cal = useResource(
    () => (range ? api.calendar(range.start, range.end) : Promise.resolve(null)),
    [range?.start, range?.end],
  );
  const items = useMemo(() => cal.data?.items ?? [], [cal.data]);
  const fcEvents = useMemo(() => toFcEvents(items, timeZone, drag), [items, timeZone, drag]);
  const hours = useMemo(() => slotRange(items, timeZone, prefs), [items, timeZone, prefs]);
  const selected = items.find((i) => `${i.kind}:${i.id}` === selectedKey) ?? null;
  const api$ = () => calRef.current?.getApi();
  const getNow = useCallback(() => instantToWall(new Date(), timeZone), [timeZone]);

  /** Clicking (or dragging over) empty calendar cells opens the new-event dialog at that time. */
  function onSelectSlot(arg: DateSelectArg) {
    let startWall = arg.start;
    let endWall = arg.end;
    let allDay = arg.allDay;
    if (arg.allDay && view === "dayGridMonth" && arg.end.getTime() - arg.start.getTime() <= 86_400_000) {
      // One day clicked in the month view: a timed event (1 hour at the start of the work day).
      const [h = 9, m = 0] = (prefs?.work_start ?? "09:00").split(":").map(Number);
      startWall = new Date(arg.start.getTime() + (h * 60 + m) * 60_000);
      endWall = new Date(startWall.getTime() + 60 * 60_000);
      allDay = false;
    } else if (arg.allDay) {
      // FullCalendar's all-day end is exclusive; the dialog's all-day end is the last day (inclusive).
      endWall = new Date(arg.end.getTime() - 86_400_000);
      if (endWall < startWall) endWall = startWall;
    } else if (arg.end.getTime() - arg.start.getTime() < 60 * 60_000) {
      // A single click selects one slot; propose one hour like the "New event" button.
      endWall = new Date(arg.start.getTime() + 60 * 60_000);
    }
    setEventPrefill({
      start: wallToInstant(startWall, timeZone).toISOString(),
      end: wallToInstant(endWall, timeZone).toISOString(),
      allDay,
    });
    setEventOpen(true);
    api$()?.unselect();
  }

  function closePopup() {
    setPopupOpen(false);
    setEditing(null);
    setSelectedKey("");
  }

  async function openEdit(id: string | undefined = selected?.kind === "event" ? selected.id : undefined) {
    if (!id) return;
    setError(null);
    try {
      setEditing(await api.events.get(id));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  /** Cancel keeps the event (greyed out, no reminders); the same call with "scheduled" undoes it. */
  async function setEventStatus(status: "canceled" | "scheduled") {
    if (selected?.kind === "event") await setEventStatusFor(selected.id, status);
  }

  async function setEventStatusFor(id: string | undefined, status: "canceled" | "scheduled") {
    if (!id) return;
    setError(null);
    try {
      await api.events.update(id, { status });
      cal.reload();
    } catch (e) {
      const conflicts = conflictsOf(e);
      if (conflicts) {
        setPending({
          conflicts,
          apply: async () => {
            try {
              await api.events.update(id, { status, allow_conflict: true });
              setPending(null);
              cal.reload();
            } catch (err) {
              setPending(null);
              setError(errorMessage(err));
            }
          },
          cancel: () => setPending(null),
        });
      } else setError(errorMessage(e));
    }
  }

  function onDatesSet(arg: DatesSetArg) {
    setTitle(arg.view.title);
    const start = wallToInstant(arg.start, timeZone).toISOString();
    const end = wallToInstant(arg.end, timeZone).toISOString();
    // FullCalendar calls datesSet again when options change; keep the same object to avoid a render loop.
    setRange((prev) => (prev && prev.start === start && prev.end === end ? prev : { start, end }));
  }

  /** Persist a new time for an item; conflicts open the dialog, other errors revert. */
  async function persistMove(item: Pick<CalendarItem, "kind" | "id">, startIso: string, endIso: string, revert: () => void) {
    const send = (allow: boolean) =>
      item.kind === "work_session"
        ? api.sessions.update(item.id, { start_at: startIso, end_at: endIso, allow_conflict: allow })
        : api.events.update(item.id, { start_at: startIso, end_at: endIso, allow_conflict: allow });
    setError(null);
    try {
      if (item.kind === "event") {
        const master = await api.events.get(item.id);
        if (master.recurrence_rule) {
          revert();
          setError(t("calendar.recurringNotMovable"));
          return;
        }
        if (master.is_fixed) {
          revert(); // fixed events are never moved
          return;
        }
      }
      await send(false);
      cal.reload();
    } catch (e) {
      const conflicts = conflictsOf(e);
      if (conflicts) {
        setPending({
          conflicts,
          apply: async () => {
            try {
              await send(true);
              setPending(null);
              cal.reload();
            } catch (e2) {
              setPending(null);
              revert();
              setError(errorMessage(e2));
            }
          },
          cancel: () => {
            setPending(null);
            revert();
            cal.reload();
          },
        });
      } else {
        revert();
        setError(errorMessage(e));
        cal.reload();
      }
    }
  }

  function onDropOrResize(arg: EventDropArg | EventResizeDoneArg) {
    const { start, end, extendedProps } = arg.event;
    const p = extendedProps as FcEventInput["extendedProps"];
    if (!start || !end || (p.kind !== "work_session" && p.kind !== "event")) {
      arg.revert();
      return;
    }
    void persistMove(
      { kind: p.kind, id: p.rawId },
      wallToInstant(start, timeZone).toISOString(),
      wallToInstant(end, timeZone).toISOString(),
      () => arg.revert(),
    );
  }

  async function transition(to: SessionStatus) {
    if (!selected) return;
    setError(null);
    try {
      await api.sessions.transition(selected.id, { to });
      cal.reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function removeSelected() {
    if (!selected) return;
    try {
      if (selected.kind === "work_session") await api.sessions.remove(selected.id);
      else if (selected.kind === "event") await api.events.remove(selected.id);
      setDeleteOpen(false);
      closePopup();
      cal.reload();
    } catch (e) {
      setDeleteOpen(false);
      closePopup();
      setError(errorMessage(e));
    }
  }

  /** "Event", "Work session · Planned", "Event · Canceled": a plain event says "Event" once (its status label is also "Event"). */
  function itemLabel(kind: FcEventInput["extendedProps"]["kind"], status: FcEventInput["extendedProps"]["status"], sep = " · "): string {
    const kindLabel = t(kind === "deadline" ? "kind.deadline" : kind === "work_session" ? "kind.session" : "kind.appointment");
    const statusLabel = t(statusLabelKey(status));
    return statusLabel === kindLabel ? kindLabel : `${kindLabel}${sep}${statusLabel}`;
  }

  function renderEvent(arg: EventContentArg) {
    const p = arg.event.extendedProps as FcEventInput["extendedProps"];
    const key = toStatusKey(p.status);
    const Icon = p.kind === "deadline" ? Flag : statusIcons[key];
    return (
      <div className="flex items-start gap-1 overflow-hidden px-1 text-xs leading-tight">
        <Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
        <div className="min-w-0">
          {arg.timeText && p.kind !== "deadline" ? <div className="font-semibold">{arg.timeText}</div> : null}
          <div dir="auto" className="font-medium">
            {arg.event.title}
          </div>
          <div>{itemLabel(p.kind, p.status)}</div>
        </div>
      </div>
    );
  }

  /** Short (15/30 min) items can clip their label, so the full text is also the accessible name. */
  function onEventMount(arg: EventMountArg) {
    const p = arg.event.extendedProps as FcEventInput["extendedProps"];
    const full = `${arg.event.title}, ${itemLabel(p.kind, p.status, ", ")}, ${fmt.timeRange(p.startIso, p.endIso)}`;
    arg.el.setAttribute("title", full);
    arg.el.setAttribute("aria-label", full);
    arg.el.setAttribute("role", "button");
    arg.el.setAttribute("tabindex", "0");
    arg.el.dataset["status"] = p.status;
    arg.el.dataset["kind"] = p.kind;
  }

  const itemPanel = selected ? (
      <div data-testid="selected-item" className="flex flex-wrap items-center gap-3 rounded-md border border-subtle bg-canvas p-3 text-sm">
        <div className="min-w-0">
          <p className="font-semibold" dir="auto">
            {selected.title}
          </p>
          <p className="text-ink-muted">
            {fmt.day(selected.start_at)} · {fmt.timeRange(selected.start_at, selected.end_at)}
          </p>
        </div>
        <AppStatusBadge status={toStatusKey(selected.status)} labelKey={statusLabelKey(selected.status)} />
        <div className="ms-auto flex flex-wrap gap-2">
          {selected.kind === "work_session"
            ? SESSION_ACTIONS[selected.status as SessionStatus]?.map((to) => (
                <Button key={to} size="sm" variant="secondary" onClick={() => void transition(to)}>
                  {t(
                    to === "in_progress"
                      ? "tasks.action.start"
                      : to === "completed"
                        ? "tasks.action.complete"
                        : to === "canceled"
                          ? "tasks.action.cancel"
                          : selected.status === "in_progress"
                            ? "tasks.action.pause"
                            : "tasks.action.reopen",
                  )}
                </Button>
              ))
            : null}
          {selected.kind === "event" ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => void openEdit()}>
                {t("calendar.editEvent")}
              </Button>
              {selected.status === "canceled" ? (
                <Button size="sm" variant="secondary" onClick={() => void setEventStatus("scheduled")}>
                  {t("calendar.undoCancel")}
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => void setEventStatus("canceled")}>
                  {t("calendar.cancelEvent")}
                </Button>
              )}
            </>
          ) : null}
          {selected.kind !== "deadline" ? (
            <Button size="sm" variant="ghost" onClick={() => setDeleteOpen(true)}>
              {t("common.delete")}
            </Button>
          ) : null}
        </div>
        <div className="basis-full">
          <RemindersEditor
            key={`${selected.kind}:${selected.id}`}
            targetType={selected.kind === "work_session" ? "work_session" : selected.kind === "deadline" ? "deadline" : "event"}
            targetId={selected.kind === "deadline" ? (selected.task_id ?? selected.id) : selected.id}
          />
        </div>
      </div>
  ) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("calendar.intro")}
        descriptionClassName="max-md:hidden"
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setEventPrefill(null);
                setEventOpen(true);
              }}
            >
              <CalendarPlus aria-hidden="true" className="size-4" />
              {t("calendar.newEvent")}
            </Button>
            <Button
              onClick={() => {
                setPrefill(null);
                setSessionOpen(true);
              }}
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("calendar.newSession")}
            </Button>
          </>
        }
      />

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <IconButton
              variant="secondary"
              aria-label={t("calendar.prev")}
              icon={<ChevronLeft className="size-5 rtl:-scale-x-100" />}
              onClick={() => api$()?.prev()}
            />
            <IconButton
              variant="secondary"
              aria-label={t("calendar.next")}
              icon={<ChevronRight className="size-5 rtl:-scale-x-100" />}
              onClick={() => api$()?.next()}
            />
            <Button variant="secondary" onClick={() => api$()?.today()}>
              {t("calendar.today")}
            </Button>
          </div>
          <h2 className="text-base font-semibold" aria-live="polite">
            {title}
          </h2>
          <div className="ms-auto flex flex-wrap items-center gap-3">
            <SegmentedControl<View>
              aria-label={t("calendar.view")}
              value={view}
              onChange={(v) => {
                setView(v);
                api$()?.changeView(v);
              }}
              options={[
                { value: "timeGridDay", label: t("calendar.day") },
                { value: "timeGridWeek", label: t("calendar.week") },
                { value: "dayGridMonth", label: t("calendar.month") },
                { value: "listWeek", label: t("calendar.list") },
              ]}
            />
          </div>
        </div>

        {error ? <InlineError>{error}</InlineError> : null}

        {selected && !popupOpen ? itemPanel : null}

        {cal.error ? <ErrorState error={cal.error} onRetry={cal.reload} /> : null}
        {!cal.error && cal.data && items.length === 0 ? <p className="text-sm text-ink-muted">{t("calendar.empty")}</p> : null}

        <div className="tm-calendar">
          <FullCalendar
            // Remount when the locale or time zone changes so FullCalendar re-reads direction, locale and clock.
            key={`${locale}-${timeZone}`}
            ref={calRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView={view}
            headerToolbar={false}
            height="auto"
            locales={[heLocale, arLocale]}
            locale={intlLocale(locale)}
            direction={localeDir(locale)}
            // Wall-clock times of the preference zone are rendered as UTC (named zones need a premium/3rd-party plugin).
            timeZone="UTC"
            now={getNow}
            slotDuration={`00:${slot}:00`}
            slotLabelInterval="01:00"
            slotMinTime={hours.min}
            slotMaxTime={hours.max}
            scrollTime={prefs ? `${prefs.work_start}:00` : "08:00:00"}
            nowIndicator
            allDaySlot
            allDayText={t("calendar.allDay")}
            firstDay={FIRST_DAY[prefs?.week_start ?? "monday"]}
            selectable
            selectMirror
            unselectAuto={false}
            select={onSelectSlot}
            editable={drag}
            eventStartEditable={drag}
            eventDurationEditable={drag}
            eventInteractive
            events={fcEvents}
            eventClassNames={(arg) => {
              const p = arg.event.extendedProps as FcEventInput["extendedProps"];
              return ["tm-ev", calendarStatusClass(p.status), `tm-kind-${p.kind}`, ...(p.kind === "deadline" ? ["tm-ev-deadline"] : [])];
            }}
            eventContent={renderEvent}
            eventDidMount={onEventMount}
            eventClick={(arg) => {
              const p = arg.event.extendedProps as FcEventInput["extendedProps"];
              setSelectedKey(`${p.kind}:${p.rawId}`);
              setPopupOpen(true); // a pop-up window opens for the clicked item
              if (p.kind === "event") void openEdit(p.rawId);
            }}
            eventDrop={onDropOrResize}
            eventResize={onDropOrResize}
            datesSet={onDatesSet}
          />
        </div>
      </Card>

      <SessionDialog
        open={sessionOpen}
        prefill={prefill}
        onClose={() => setSessionOpen(false)}
        onCreated={() => {
          setSessionOpen(false);
          cal.reload();
        }}
      />
      <EventDialog
        open={eventOpen}
        prefill={eventPrefill}
        onClose={() => setEventOpen(false)}
        onCreated={() => {
          setEventOpen(false);
          cal.reload();
        }}
      />
      <EventDialog
        open={editing !== null}
        editing={editing}
        canceled={selected?.status === "canceled"}
        onClose={closePopup}
        onCreated={() => {
          closePopup();
          cal.reload();
        }}
        onToggleCancel={() => {
          const undo = selected?.status === "canceled";
          closePopup();
          void setEventStatusFor(editing?.id, undo ? "scheduled" : "canceled");
        }}
        onDelete={() => {
          setEditing(null);
          setDeleteOpen(true);
        }}
      />
      <Dialog open={popupOpen && selected !== null && selected.kind !== "event"} onClose={closePopup} title={selected?.title ?? ""}>
        {popupOpen && selected && selected.kind !== "event" ? itemPanel : null}
      </Dialog>
      <ConflictDialog
        conflicts={pending?.conflicts ?? null}
        onAnyway={() => pending?.apply()}
        onCancel={() => pending?.cancel()}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={t("calendar.deleteTitle")}
        description={selected ? t("calendar.deleteText", { title: selected.title }) : ""}
        confirmLabel={t("common.delete")}
        onCancel={() => {
          setDeleteOpen(false);
          closePopup();
        }}
        onConfirm={removeSelected}
      />
    </div>
  );
}
