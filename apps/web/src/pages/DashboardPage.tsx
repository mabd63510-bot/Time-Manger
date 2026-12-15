import { api, type CalendarItem, type TaskOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Label, StatCard, cn } from "@time-manger/ui";
import { CalendarCheck, Check, ChevronRight, ListChecks, Sun, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { CategoryBadge } from "../components/CategoryBadge";
import { CheckInCard } from "../components/CheckInCard";
import { ErrorState, InlineError } from "../components/common";
import { useCategories } from "../data/categories";
import { usePrefs } from "../data/prefs";
import { errorMessage, useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { useMinutes } from "../i18n/useMinutes";
import { CategoryIcon } from "../components/CategoryIcon";
import { categorySolidClass } from "../lib/categoryStyle";
import { currentEvent } from "../lib/eventTheme";
import { notifyCalendarChanged } from "../components/useEventTheme";
import { parseQuickAdd } from "../lib/quickAdd";
import { addDays, startOfDay } from "../lib/tz";
import { GetReady } from "./calendar/GetReady";
import { QuickNotes } from "./home/QuickNotes";
import { WeekDetails } from "./home/WeekDetails";

/**
 * Home, design A "Now card" (docs/design/home-rework): the event happening now, big, in its category's
 * color, with time left and its Get ready checklist; what's next; today's key tasks; quick add; the
 * check-in when needed; a small This week tile (its "More numbers" opens the charts here); Quick note.
 * The whole app's accent follows the current event's category (components/useEventTheme).
 */
export function DashboardPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const now = useNow();

  // A new day re-reads the feed; the 30-second tick only moves "now".
  const dayKey = new Date(now).toDateString();
  const span = useMemo(() => {
    const dayStart = startOfDay(new Date(dayKey), timeZone);
    return { dayStart: dayStart.toISOString(), dayEnd: addDays(dayStart, 1, timeZone).toISOString(), weekEnd: addDays(dayStart, 7, timeZone).toISOString() };
  }, [timeZone, dayKey]);

  const feed = useResource(() => api.calendar(span.dayStart, span.weekEnd), [span.dayStart, span.weekEnd]);
  const tasks = useResource(() => api.tasks.list(), []);
  const week = useResource(() => api.analytics.summary("week"), [timeZone]);
  const error = feed.error ?? tasks.error;
  const reload = () => {
    feed.reload();
    tasks.reload();
    week.reload();
  };

  const events = (feed.data?.items ?? []).filter((i) => i.kind === "event" && i.status !== "canceled" && !i.all_day);
  // the same rule as the app color: when events overlap, the one that started last
  const current = currentEvent(events, now);
  const next = events.filter((e) => Date.parse(e.start_at) > now).sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null;
  // The current event's end starts the next "now": read the feed again then.
  useEffect(() => {
    const until = current ? Date.parse(current.end_at) : next ? Date.parse(next.start_at) : null;
    if (until === null) return;
    const ms = until - Date.now() + 1000;
    if (ms <= 0 || ms > 2 ** 31 - 1) return;
    const id = window.setTimeout(() => feed.reload(), ms);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, current?.end_at, next?.id, next?.start_at]);

  // A change here (Done, Get ready) may change what colors the app: tell the theme to look again.
  useEffect(() => {
    if (feed.data) notifyCalendarChanged();
  }, [feed.data]);

  return (
    <div className="space-y-5" data-testid="home" data-theme={current?.category_color ?? "none"}>
      <p className="text-sm text-ink">
        {fmt.long(new Date(now))} · {t(`dashboard.hero.${partOfDay(timeZone)}`)}
      </p>
      {error ? <ErrorState error={error} onRetry={reload} /> : null}
      {/* one fixed column on phones: an "auto" column would grow to its widest content and overflow */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {current ? <NowCard item={current} now={now} onChanged={reload} /> : <FreeCard next={next} loaded={!!feed.data} />}
          {current && next ? <NextCard item={next} now={now} /> : null}
        </div>
        <div className="space-y-4">
          <KeyTasks tasks={tasks.data?.items ?? null} dayEnd={span.dayEnd} onChanged={reload} />
          <QuickAdd onAdded={reload} />
          <WeekTile done={week.data?.tasks.completed} missed={week.data?.time.missed_sessions} />
          <QuickNotes />
        </div>
      </div>
      {/* "Did it happen?": shown only when something is waiting for an answer */}
      <CheckInCard onChanged={reload} />
    </div>
  );
}

/** The current time, updated every 30 seconds (time left, the "now" event). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** Morning, afternoon or evening in the user's time zone. */
function partOfDay(timeZone: string): "morning" | "afternoon" | "evening" {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(new Date()));
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

function NowCard({ item, now, onChanged }: { item: CalendarItem; now: number; onChanged: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const mins = useMinutes();
  const { byId } = useCategories();
  const cat = item.category_id ? byId.get(item.category_id) : undefined;
  const detail = useResource(() => api.events.get(item.id), [item.id]);
  const start = Date.parse(item.start_at);
  const end = Date.parse(item.end_at);
  const pct = Math.min(100, Math.max(0, Math.round(((now - start) / (end - start)) * 100)));
  const left = mins(Math.max(1, Math.ceil((end - now) / 60_000)));
  const ev = detail.data;
  return (
    <section aria-labelledby="now-h" data-testid="now-card" className="rounded-2xl bg-accent p-5 text-on-accent shadow-soft">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true" className="relative grid size-3 place-items-center">
          <span className="absolute size-3 animate-ping rounded-full bg-on-accent opacity-40 motion-reduce:hidden" />
          <span className="size-2 rounded-full bg-on-accent" />
        </span>
        {t("home.now")}
        {cat ? (
          <>
            {" · "}
            <CategoryIcon name={item.category_icon} className="size-4" />
            <span dir="auto">{cat.name}</span>
          </>
        ) : null}
      </p>
      <h2 id="now-h" className="mt-1 text-2xl leading-tight font-semibold">
        <span dir="auto">{t("home.until", { title: item.title, time: fmt.time(item.end_at) })}</span>
      </h2>
      {ev?.location ? (
        <p dir="auto" className="mt-1 text-sm">
          {ev.location}
        </p>
      ) : null}
      <div
        role="progressbar"
        aria-label={t("home.nowLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={t("home.left", { time: left })}
        className="mt-4 h-1.5 overflow-hidden rounded-full bg-on-accent/30"
      >
        <div className="h-full rounded-full bg-on-accent" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs font-medium">
        <bdi>{fmt.time(item.start_at)}</bdi>
        <span data-testid="time-left">{t("home.left", { time: left })}</span>
        <bdi>{fmt.time(item.end_at)}</bdi>
      </div>
      {ev ? (
        <div className="mt-4 rounded-xl bg-surface p-1 text-ink">
          <GetReady
            event={{
              id: ev.id,
              title: ev.title,
              start_at: item.start_at,
              end_at: item.end_at,
              all_day: ev.all_day,
              is_recurring: !!ev.recurrence_rule,
              category_id: ev.category_id,
              status: ev.status,
            }}
            seriesStart={ev.start_at}
            onChanged={onChanged}
          />
        </div>
      ) : null}
      <Link
        to={`/calendar?event=${encodeURIComponent(item.id)}&at=${encodeURIComponent(item.start_at)}`}
        className="mt-3 inline-flex items-center gap-1 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-accent"
      >
        {t("home.openCalendar")}
        <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
      </Link>
    </section>
  );
}

function ReadyPill({ done, total }: { done: number; total: number }) {
  const { t } = useTranslation();
  if (total === 0) return null;
  const all = done === total;
  return (
    <span
      data-testid="next-ready"
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        all ? "bg-status-completed-soft text-status-completed" : "bg-status-pending-soft text-status-pending",
      )}
    >
      <ListChecks aria-hidden="true" className="size-3.5" />
      {all ? t("home.ready") : t("home.readyCount", { done, total })}
    </span>
  );
}

function NextCard({ item, now }: { item: CalendarItem; now: number }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const mins = useMinutes();
  const start = Date.parse(item.start_at);
  const sameDay = new Date(start).toDateString() === new Date(now).toDateString();
  return (
    <Card data-testid="next-card" className="flex items-center gap-3">
      <span aria-hidden="true" className={cn("grid size-10 shrink-0 place-items-center rounded-xl", categorySolidClass(item.category_color))}>
        <CategoryIcon name={item.category_icon} className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs text-ink-muted">{t("home.next")}</p>
        <p dir="auto" className="truncate font-semibold">
          {item.title}
        </p>
        <p className="text-xs text-ink-muted">
          <bdi>{sameDay ? fmt.timeRange(item.start_at, item.end_at) : fmt.dayTime(item.start_at)}</bdi> ·{" "}
          {t("home.nextIn", { time: mins(Math.ceil((start - now) / 60_000)) })}
        </p>
      </div>
      <ReadyPill done={item.linked_done ?? 0} total={item.linked_total ?? 0} />
    </Card>
  );
}

/** No event right now: the calm default, with what is next. */
function FreeCard({ next, loaded }: { next: CalendarItem | null; loaded: boolean }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (
    <section aria-labelledby="free-h" data-testid="now-card" data-free="true" className="rounded-2xl border border-subtle bg-surface p-5 shadow-soft">
      <p className="flex items-center gap-2 text-sm font-semibold text-accent">
        <Sun aria-hidden="true" className="size-4" />
        {t("home.now")}
      </p>
      <h2 id="free-h" className="mt-1 text-2xl leading-tight font-semibold">
        {t("home.free")}
      </h2>
      {loaded ? (
        <p className="mt-1 text-sm">
          {next ? <bdi dir="auto">{t("home.freeNext", { title: next.title, time: fmt.dayTime(next.start_at) })}</bdi> : t("home.freeNone")}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-muted">{t("home.calm")}</p>
      {next ? (
        <div className="mt-3 flex items-center gap-2">
          <ReadyPill done={next.linked_done ?? 0} total={next.linked_total ?? 0} />
        </div>
      ) : null}
    </section>
  );
}

const RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

/** The three most important open tasks due today (or overdue), with a one-tap Done. */
function KeyTasks({ tasks, dayEnd, onChanged }: { tasks: TaskOut[] | null; dayEnd: string; onChanged: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { byId } = useCategories();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = Date.parse(dayEnd);
  const key = (tasks ?? [])
    .filter((x) => !x.parent_task_id && (x.status === "pending" || x.status === "in_progress" || x.status === "missed") && x.deadline_at && Date.parse(x.deadline_at) < end)
    .sort((a, b) => (RANK[a.priority] ?? 9) - (RANK[b.priority] ?? 9) || (a.deadline_at ?? "").localeCompare(b.deadline_at ?? ""))
    .slice(0, 3);

  async function done(x: TaskOut) {
    setBusy(x.id);
    setError(null);
    try {
      await api.tasks.transition(x.id, "completed");
      setNotice(t("home.doneMsg", { title: x.title }));
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card data-testid="key-tasks">
      <div className="flex items-center justify-between gap-2">
        <CardTitle as="h2">{t("home.keyTasks")}</CardTitle>
        <Link to="/tasks" className="text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          {t("home.allTasks")}
        </Link>
      </div>
      <div aria-live="polite">{notice ? <p className="mt-2 text-sm">{notice}</p> : null}</div>
      {error ? <InlineError>{error}</InlineError> : null}
      {tasks && key.length === 0 ? <p className="mt-3 text-sm">{t("home.keyEmpty")}</p> : null}
      <ul className="mt-2 divide-y divide-subtle" aria-label={t("home.keyTasks")}>
        {key.map((x) => (
          <li key={x.id} className="flex items-center gap-3 py-2.5" data-testid="key-task">
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-sm font-medium">
                {x.title}
              </p>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                {x.category_id ? <CategoryBadge variant="solid" category={byId.get(x.category_id)} label={x.category ?? ""} className="py-0" /> : null}
                <bdi>
                  {x.status === "missed" ? t("tasks.board.wasDue", { when: fmt.dayTime(x.deadline_at!) }) : `${t("tasks.due")}: ${fmt.time(x.deadline_at!)}`}
                </bdi>
              </p>
            </div>
            <Button size="sm" variant="secondary" disabled={busy !== null} aria-label={`${t("home.done")}: ${x.title}`} onClick={() => void done(x)}>
              <Check aria-hidden="true" className="size-4" />
              {t("home.done")}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function WeekTile({ done, missed }: { done: number | undefined; missed: number | undefined }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  return (
    <Card data-testid="week-tile" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <CardTitle as="h2">{t("home.thisWeek")}</CardTitle>
        <Button size="sm" variant="ghost" aria-expanded={open} aria-controls="week-more" onClick={() => setOpen((o) => !o)}>
          {open ? t("home.less") : t("home.more")}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <StatCard label={t("dashboard.statDone")} value={done === undefined ? "…" : fmt.num(done)} icon={<CalendarCheck className="size-5" />} />
        <StatCard label={t("dashboard.statMissed")} value={missed === undefined ? "…" : fmt.num(missed)} icon={<TriangleAlert className="size-5" />} />
      </div>
      {open ? (
        <div id="week-more" className="border-t border-subtle pt-3">
          <WeekDetails />
        </div>
      ) : null}
    </Card>
  );
}

function QuickAdd({ onAdded }: { onAdded: () => void }) {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    const parsed = parseQuickAdd(text, new Date(), timeZone);
    setBusy(true);
    setFailed(false);
    try {
      await api.tasks.create({ title: parsed.title, deadline_at: parsed.deadline_at });
      setAdded(parsed.title);
      setText("");
      onAdded();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle as="h2">{t("dashboard.quickAdd")}</CardTitle>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={submit}>
        <div className="min-w-48 flex-1 space-y-1">
          <Label htmlFor="quick-add">{t("dashboard.quickAddLabel")}</Label>
          <Input id="quick-add" aria-describedby="quick-add-hint" placeholder={t("dashboard.quickAddPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
        </div>
        <Button type="submit" disabled={busy || !text.trim()}>
          {t("common.add")}
        </Button>
      </form>
      <p id="quick-add-hint" className="mt-2 text-xs text-ink-muted">
        {t("dashboard.quickAddHint")}
      </p>
      {added ? (
        <p role="status" className="mt-2 text-sm">
          {t("dashboard.quickAdded", { title: added })}
        </p>
      ) : null}
      {failed ? <InlineError>{t("dashboard.quickAddFailed")}</InlineError> : null}
    </Card>
  );
}
