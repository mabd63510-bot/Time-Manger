import { api, type EventOccurrence } from "@time-manger/contracts";
import { Button, Dialog, Input } from "@time-manger/ui";
import { CalendarPlus, Check, Link2, Repeat, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePrefs } from "../data/prefs";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { fromOccurrence, groupByDay, searchOccurrences, type LinkedEvent } from "../lib/eventLink";
import { addDays, startOfDay } from "../lib/tz";
import { EventDialog } from "../pages/calendar/ScheduleDialogs";
import { ErrorState } from "./common";

const RANGES = [7, 30, 90] as const;
type Range = (typeof RANGES)[number];

export interface EventPickerProps {
  open: boolean;
  /** The event (occurrence) linked now, highlighted in the list. */
  current?: LinkedEvent | null;
  /** Title for "New event for this task" (the task's title). */
  newEventTitle?: string;
  onClose: () => void;
  onPick: (ev: LinkedEvent) => void;
}

/** Choose one of your upcoming events (repeating events show each occurrence) or make a new one. */
export function EventPicker(props: EventPickerProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={props.open} onClose={props.onClose} title={t("link.pickerTitle")} className="tm-event-picker">
      {props.open ? <PickerBody {...props} /> : null}
    </Dialog>
  );
}

function PickerBody({ current, newEventTitle, onClose, onPick }: EventPickerProps) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const [range, setRange] = useState<Range>(30);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [now] = useState(() => Date.now());
  const window_ = useMemo(() => {
    const from = startOfDay(new Date(), timeZone);
    return { start: from.toISOString(), end: addDays(from, range + 1, timeZone).toISOString() };
  }, [range, timeZone]);
  const list = useResource(() => api.events.occurrences(window_.start, window_.end), [window_.start, window_.end]);
  const upcoming = (list.data ?? []).filter((o) => Date.parse(o.end_at) > now);
  const groups = groupByDay(searchOccurrences(upcoming, query), timeZone);
  const isCurrent = (o: EventOccurrence) => !!current && current.id === o.event_id && Date.parse(current.start_at) === Date.parse(o.start_at);

  return (
    <div className="space-y-3" data-testid="event-picker">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <Input
          aria-label={t("link.search")}
          placeholder={t("link.search")}
          dir="auto"
          className="ps-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div role="group" aria-label={t("link.pickerTitle")} className="flex flex-wrap gap-2">
        {RANGES.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            className="h-8 whitespace-nowrap rounded-full border border-strong px-3 text-sm text-ink hover:bg-accent-soft aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={() => setRange(r)}
          >
            {t(`link.range${r}`)}
          </button>
        ))}
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      <div className="max-h-[50vh] space-y-3 overflow-y-auto pe-1">
        {list.data && groups.length === 0 ? <p className="text-sm text-ink-muted">{t("link.noEvents")}</p> : null}
        {groups.map((g) => (
          <section key={g.day} aria-label={fmt.long(g.items[0]!.start_at)}>
            <h3 className="mb-1 text-xs font-semibold text-ink-muted">{fmt.long(g.items[0]!.start_at)}</h3>
            <ul className="space-y-1.5">
              {g.items.map((o) => (
                <li key={`${o.event_id}:${o.start_at}`}>
                  <button
                    type="button"
                    aria-current={isCurrent(o) || undefined}
                    className="flex w-full items-center gap-3 rounded-md border border-subtle bg-canvas p-2.5 text-start hover:border-accent hover:bg-accent-soft aria-[current]:border-accent aria-[current]:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    onClick={() => onPick(fromOccurrence(o))}
                  >
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate text-sm font-semibold">
                        {o.title}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-ink-muted">
                        <bdi>{o.all_day ? t("calendar.allDay") : fmt.timeRange(o.start_at, o.end_at)}</bdi>
                        {o.is_recurring ? (
                          <>
                            <Repeat aria-hidden="true" className="size-3" />
                            <span className="sr-only">{t("link.repeats")}</span>
                          </>
                        ) : null}
                      </span>
                    </span>
                    {o.linked_total ? (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent"
                        aria-label={t("link.linkedCount", { count: o.linked_total })}
                      >
                        <Link2 aria-hidden="true" className="size-3" />
                        {o.linked_total}
                      </span>
                    ) : null}
                    {isCurrent(o) ? <Check aria-hidden="true" className="size-4 text-accent" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex flex-wrap justify-between gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={() => setCreating(true)}>
          <CalendarPlus aria-hidden="true" className="size-4" />
          {t("link.newEvent")}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>
      <EventDialog
        open={creating}
        prefillTitle={newEventTitle}
        onClose={() => setCreating(false)}
        onCreated={(ev) => {
          setCreating(false);
          if (ev) onPick({ id: ev.id, title: ev.title, start_at: ev.start_at, end_at: ev.end_at, all_day: ev.all_day, is_recurring: !!ev.recurrence_rule, category_id: ev.category_id });
          else list.reload();
        }}
      />
    </div>
  );
}
