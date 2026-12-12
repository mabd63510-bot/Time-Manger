import { api, type FinderOut, type FoundEventOut } from "@time-manger/contracts";
import { Button, Dialog, Input, Select, cn } from "@time-manger/ui";
import { CalendarCheck, CalendarPlus, ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { intlLocale } from "../i18n";
import { apiErrorText } from "../lib/apiError";
import { InlineError } from "./common";

type Weekday = NonNullable<FoundEventOut["weekday"]>;
const WEEKDAYS: Weekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** One suggestion as the user is editing it. */
interface Row {
  key: number;
  on: boolean;
  title: string;
  repeat: "weekly" | "once";
  weekday: Weekday;
  date: string; // yyyy-mm-dd
  start: string; // HH:MM or "" for all day
  end: string;
  evidence: string;
  exists: boolean;
}

/** yyyy-mm-dd of a local calendar date. */
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** The next date (from `from`, inclusive) that falls on `weekday`. */
function nextWeekday(from: string, weekday: Weekday): string {
  const d = parseYmd(from);
  const want = WEEKDAYS.indexOf(weekday);
  d.setDate(d.getDate() + ((want - d.getDay() + 7) % 7));
  return ymd(d);
}

/** About half a year ahead, at the end of that month (a typical semester end). */
function defaultUntil(today: Date): string {
  return ymd(new Date(today.getFullYear(), today.getMonth() + 7, 0));
}

function toRow(e: FoundEventOut, today: string): Row {
  const weekday: Weekday = e.weekday ?? WEEKDAYS[parseYmd(e.date ?? today).getDay()] ?? "MO";
  return {
    key: e.id,
    on: !e.exists,
    title: e.title,
    repeat: e.repeat,
    weekday,
    date: e.date ?? nextWeekday(today, weekday),
    start: e.start ?? "",
    end: e.end ?? "",
    evidence: e.evidence,
    exists: e.exists,
  };
}

/**
 * Review screen for events found in a file or pasted text: tick, edit, then add.
 * Nothing is written until the user presses "Add". Give it a new `key` for each search.
 */
export function EventFinderDialog({ found, source, onClose, onAdded }: { found: FinderOut | null; source: string; onClose: () => void; onAdded: (count: number) => void }) {
  const { t, i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  const today = ymd(new Date());
  const [rows, setRows] = useState<Row[]>(() => (found ? found.events.map((e) => toRow(e, today)) : []));
  const [startsOn, setStartsOn] = useState(today);
  const [until, setUntil] = useState(defaultUntil(new Date()));
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dayName = useMemo(() => {
    const f = new Intl.DateTimeFormat(lng, { weekday: "long" });
    return (w: Weekday) => f.format(new Date(2024, 0, 7 + WEEKDAYS.indexOf(w))); // 7 Jan 2024 is a Sunday
  }, [lng]);
  const dateText = useMemo(() => {
    const f = new Intl.DateTimeFormat(lng, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
    return (s: string) => f.format(parseYmd(s));
  }, [lng]);

  const chosen = rows.filter((r) => r.on);
  const hasWeekly = rows.some((r) => r.repeat === "weekly");
  const set = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const allOn = rows.length > 0 && chosen.length === rows.length;

  function badTime(r: Row): boolean {
    if (!r.start && !r.end) return false;
    return !r.start || !r.end || r.end <= r.start;
  }

  async function add() {
    setError(null);
    const bad = chosen.find((r) => !r.title.trim() || badTime(r));
    if (bad) {
      setEditing(bad.key);
      return setError(t("eventFinder.fixRow", { title: bad.title || "—" }));
    }
    if (hasWeekly && until < startsOn) return setError(t("eventFinder.untilBeforeStart"));
    setBusy(true);
    try {
      const out = await api.eventFinder.add({
        items: chosen.map((r) => ({
          title: r.title.trim(),
          repeat: r.repeat,
          ...(r.repeat === "weekly" ? { weekday: r.weekday } : { date: r.date }),
          start: r.start || null,
          end: r.end || null,
        })),
        starts_on: startsOn,
        until,
        source_item_id: found?.source_item_id ?? null,
      });
      onAdded(out.created);
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={found !== null}
      onClose={onClose}
      title={t("eventFinder.title", { source })}
      description={t("eventFinder.intro")}
      className="w-[min(46rem,calc(100vw-1.5rem))]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-muted" data-testid="finder-count">
            {t("eventFinder.selected", { n: chosen.length, total: rows.length })} ·{" "}
            <button type="button" className="font-medium text-accent underline-offset-2 hover:underline" onClick={() => setRows((rs) => rs.map((r) => ({ ...r, on: !allOn })))}>
              {allOn ? t("eventFinder.selectNone") : t("eventFinder.selectAll")}
            </button>
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button disabled={busy || chosen.length === 0} onClick={() => void add()} data-testid="finder-add">
              <CalendarPlus aria-hidden="true" className="size-4" />
              {t("eventFinder.add", { n: chosen.length })}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {rows.length === 0 ? (
          <p className="rounded-md border border-subtle bg-surface p-3 text-sm" data-testid="finder-none">
            {found?.ai === "busy" ? t("eventFinder.aiBusy") : found?.ai === "off" ? t("eventFinder.noneAiOff") : t("eventFinder.none")}
          </p>
        ) : null}

        {hasWeekly ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="finder-start" className="text-sm font-medium">
                {t("eventFinder.startsOn")}
              </label>
              <Input id="finder-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label htmlFor="finder-until" className="text-sm font-medium">
                {t("eventFinder.until")}
              </label>
              <Input id="finder-until" type="date" value={until} min={startsOn} onChange={(e) => setUntil(e.target.value)} />
            </div>
          </div>
        ) : null}

        <ul className="space-y-2" aria-label={t("eventFinder.listLabel")}>
          {rows.map((r) => {
            const open = editing === r.key;
            const when = r.repeat === "weekly" ? dayName(r.weekday) : dateText(r.date);
            const time = r.start && r.end ? `${r.start} – ${r.end}` : t("eventFinder.allDay");
            return (
              <li key={r.key} data-testid="finder-row" className={cn("rounded-lg border bg-surface p-3", open ? "border-accent" : "border-subtle", !r.on && "opacity-70")}>
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 shrink-0 accent-accent"
                    checked={r.on}
                    aria-label={t("eventFinder.include", { title: r.title })}
                    onChange={(e) => set(r.key, { on: e.target.checked })}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold" dir="auto">
                      {r.title}
                    </p>
                    <p className="text-sm">
                      {when} · {time}
                    </p>
                    {r.exists ? (
                      <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-accent">
                        <CalendarCheck aria-hidden="true" className="size-3.5" />
                        {t("eventFinder.exists")}
                      </p>
                    ) : (
                      <p className="mt-0.5 truncate text-xs text-ink-muted" dir="auto" title={r.evidence}>
                        {t("eventFinder.from", { text: r.evidence })}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium">{r.repeat === "weekly" ? t("eventFinder.weekly") : t("eventFinder.once")}</span>
                  <button
                    type="button"
                    className="shrink-0 rounded-md p-1 text-ink-muted hover:bg-accent-soft"
                    aria-expanded={open}
                    aria-label={t("eventFinder.edit", { title: r.title })}
                    onClick={() => setEditing(open ? null : r.key)}
                  >
                    {open ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
                  </button>
                </div>

                {open ? (
                  <div className="mt-3 grid gap-3 border-t border-subtle pt-3 sm:grid-cols-2" data-testid="finder-edit">
                    <div className="space-y-1 sm:col-span-2">
                      <label htmlFor={`fe-title-${r.key}`} className="text-sm font-medium">
                        {t("eventFinder.fTitle")}
                      </label>
                      <Input id={`fe-title-${r.key}`} dir="auto" value={r.title} maxLength={200} onChange={(e) => set(r.key, { title: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`fe-repeat-${r.key}`} className="text-sm font-medium">
                        {t("eventFinder.fRepeat")}
                      </label>
                      <Select
                        id={`fe-repeat-${r.key}`}
                        value={r.repeat}
                        onChange={(e) => {
                          const repeat = e.target.value as Row["repeat"];
                          set(r.key, repeat === "once" ? { repeat, date: nextWeekday(startsOn, r.weekday) } : { repeat, weekday: WEEKDAYS[parseYmd(r.date).getDay()] ?? r.weekday });
                        }}
                      >
                        <option value="weekly">{t("eventFinder.weekly")}</option>
                        <option value="once">{t("eventFinder.once")}</option>
                      </Select>
                    </div>
                    {r.repeat === "weekly" ? (
                      <div className="space-y-1">
                        <label htmlFor={`fe-day-${r.key}`} className="text-sm font-medium">
                          {t("eventFinder.fDay")}
                        </label>
                        <Select id={`fe-day-${r.key}`} value={r.weekday} onChange={(e) => set(r.key, { weekday: e.target.value as Weekday })}>
                          {WEEKDAYS.map((w) => (
                            <option key={w} value={w}>
                              {dayName(w)}
                            </option>
                          ))}
                        </Select>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <label htmlFor={`fe-date-${r.key}`} className="text-sm font-medium">
                          {t("eventFinder.fDate")}
                        </label>
                        <Input id={`fe-date-${r.key}`} type="date" value={r.date} onChange={(e) => e.target.value && set(r.key, { date: e.target.value })} />
                      </div>
                    )}
                    <div className="space-y-1">
                      <label htmlFor={`fe-start-${r.key}`} className="text-sm font-medium">
                        {t("eventFinder.fStart")}
                      </label>
                      <Input id={`fe-start-${r.key}`} type="time" value={r.start} onChange={(e) => set(r.key, { start: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`fe-end-${r.key}`} className="text-sm font-medium">
                        {t("eventFinder.fEnd")}
                      </label>
                      <Input id={`fe-end-${r.key}`} type="time" value={r.end} onChange={(e) => set(r.key, { end: e.target.value })} />
                    </div>
                    <p className="text-xs text-ink-muted sm:col-span-2">{badTime(r) ? <span className="font-medium text-status-missed">{t("eventFinder.badTime")}</span> : t("eventFinder.allDayHint")}</p>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {error ? <InlineError>{error}</InlineError> : null}
      </div>
    </Dialog>
  );
}
