import type { DatesSetArg, EventClickArg, EventContentArg } from "@fullcalendar/core";
import arLocale from "@fullcalendar/core/locales/ar";
import heLocale from "@fullcalendar/core/locales/he";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import listPlugin from "@fullcalendar/list";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { statusMeta } from "@time-manger/design-tokens";
import { Badge, Button, Card, IconButton, Label, PageHeader, SegmentedControl, Switch, statusIcons } from "@time-manger/ui";
import { ChevronLeft, ChevronRight, Flag, FlaskConical } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { demoCalendarEvents, type DemoCalendarEvent } from "../demo/data";
import { intlLocale, localeDir, isLocale } from "../i18n";

type View = "timeGridDay" | "timeGridWeek" | "dayGridMonth" | "listWeek";
type Slot = "15" | "30" | "60";

const selectCls =
  "h-10 rounded-md border border-strong bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function CalendarPage() {
  const { t, i18n } = useTranslation();
  const locale = isLocale(i18n.language) ? i18n.language : "en";
  const calRef = useRef<FullCalendar>(null);
  const [view, setView] = useState<View>(() =>
    window.matchMedia("(max-width: 767px)").matches ? "timeGridDay" : "timeGridWeek",
  );
  const [slot, setSlot] = useState<Slot>("30");
  const [drag, setDrag] = useState(true);
  const [title, setTitle] = useState("");
  const [moveId, setMoveId] = useState("");
  const events = useMemo(() => demoCalendarEvents(), []);
  // Stable array so FullCalendar keeps in-memory drag changes across re-renders.
  const fcEvents = useMemo(
    () =>
      events.map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        extendedProps: { status: e.status, kind: e.kind },
      })),
    [events],
  );
  const sessions = events.filter((e) => e.kind === "session");
  const timeView = view === "timeGridDay" || view === "timeGridWeek";

  const api = () => calRef.current?.getApi();

  function onDatesSet(arg: DatesSetArg) {
    setTitle(arg.view.title);
  }

  function renderEvent(arg: EventContentArg) {
    const p = arg.event.extendedProps as { status: DemoCalendarEvent["status"]; kind: DemoCalendarEvent["kind"] };
    const Icon = p.kind === "deadline" ? Flag : statusIcons[p.status];
    const statusLabel = t(statusMeta[p.status].labelKey);
    const kindLabel = p.kind === "deadline" ? `${t("kind.deadline")} · ` : "";
    return (
      <div className="flex items-start gap-1 overflow-hidden px-1 text-xs leading-tight">
        <Icon aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
        <div className="min-w-0">
          {arg.timeText && p.kind !== "deadline" ? <div className="font-semibold">{arg.timeText}</div> : null}
          <div dir="auto" className="font-medium">
            {arg.event.title}
          </div>
          <div>
            {kindLabel}
            {statusLabel}
          </div>
        </div>
      </div>
    );
  }

  function moveSession(minutes: number) {
    const ev = api()?.getEventById(moveId);
    if (!ev || !ev.start || !ev.end) return;
    ev.setDates(new Date(ev.start.getTime() + minutes * 60000), new Date(ev.end.getTime() + minutes * 60000));
  }

  function onEventClick(arg: EventClickArg) {
    setMoveId(arg.event.id);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        description={t("calendar.intro")}
        actions={<Badge icon={<FlaskConical className="size-3.5" />}>{t("calendar.demoNote")}</Badge>}
      />

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <IconButton
              variant="secondary"
              aria-label={t("calendar.prev")}
              icon={<ChevronLeft className="size-5 rtl:-scale-x-100" />}
              onClick={() => api()?.prev()}
            />
            <IconButton
              variant="secondary"
              aria-label={t("calendar.next")}
              icon={<ChevronRight className="size-5 rtl:-scale-x-100" />}
              onClick={() => api()?.next()}
            />
            <Button variant="secondary" onClick={() => api()?.today()}>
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
                api()?.changeView(v);
              }}
              options={[
                { value: "timeGridDay", label: t("calendar.day") },
                { value: "timeGridWeek", label: t("calendar.week") },
                { value: "dayGridMonth", label: t("calendar.month") },
                { value: "listWeek", label: t("calendar.list") },
              ]}
            />
            <SegmentedControl<Slot>
              aria-label={t("calendar.slotSize")}
              value={slot}
              onChange={setSlot}
              options={(["15", "30", "60"] as const).map((s) => ({
                value: s,
                label: t("calendar.minutes", { n: s }),
                disabled: !timeView,
              }))}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <Switch id="drag-toggle" checked={drag} onCheckedChange={setDrag} />
            <Label htmlFor="drag-toggle">{t("calendar.drag")}</Label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="move-session">{t("calendar.moveSession")}</Label>
            <select id="move-session" className={selectCls} value={moveId} onChange={(e) => setMoveId(e.target.value)}>
              <option value="">{t("calendar.chooseSession")}</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <Button variant="secondary" size="sm" disabled={!moveId} onClick={() => moveSession(-30)}>
              {t("calendar.earlier")}
            </Button>
            <Button variant="secondary" size="sm" disabled={!moveId} onClick={() => moveSession(30)}>
              {t("calendar.later")}
            </Button>
          </div>
        </div>
        <p className="text-xs text-ink-muted">{t("calendar.memoryOnly")}</p>

        <div className="tm-calendar">
          <FullCalendar
            // Remount when the locale changes so FullCalendar re-reads direction and locale.
            key={locale}
            ref={calRef}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView={view}
            headerToolbar={false}
            height="auto"
            locales={[heLocale, arLocale]}
            locale={intlLocale(locale)}
            direction={localeDir(locale)}
            slotDuration={`00:${slot}:00`}
            slotLabelInterval="01:00"
            slotMinTime="07:00:00"
            slotMaxTime="22:00:00"
            nowIndicator
            allDaySlot
            allDayText={t("calendar.deadlines")}
            firstDay={locale === "en" ? 1 : 0}
            editable={drag}
            eventStartEditable={drag}
            eventDurationEditable={drag}
            eventInteractive
            // Fixed appointments and deadlines are never moved (only work sessions can be).
            eventAllow={(_drop, dragged) =>
              (dragged?.extendedProps as { kind?: string } | undefined)?.kind === "session"
            }
            events={fcEvents}
            eventClassNames={(arg) => {
              const p = arg.event.extendedProps as { status: DemoCalendarEvent["status"]; kind: string };
              return ["tm-ev", `tm-ev-${statusMeta[p.status].cssKey}`, `tm-kind-${p.kind}`, ...(p.kind === "deadline" ? ["tm-ev-deadline"] : [])];
            }}
            eventContent={renderEvent}
            eventClick={onEventClick}
            datesSet={onDatesSet}
          />
        </div>
      </Card>
    </div>
  );
}
