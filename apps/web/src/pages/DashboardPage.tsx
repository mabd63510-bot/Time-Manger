import { api, type AnalyticsSummary } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Label, PageHeader, SegmentedControl, StatCard } from "@time-manger/ui";
import { CalendarCheck, CircleCheck, Clock, Inbox, TriangleAlert } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AppStatusBadge } from "../components/AppStatusBadge";
import { ChartCard, DataTable, Swatch } from "../components/charts";
import { ErrorState, InlineError } from "../components/common";
import { usePrefs } from "../data/prefs";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { useMinutes } from "../i18n/useMinutes";
import { barPercent } from "../lib/analytics";
import { parseQuickAdd } from "../lib/quickAdd";
import { statusLabelKey, toStatusKey } from "../lib/status";
import { chart, chartSwatch } from "../lib/tokens-pending";
import { addDays, startOfDay } from "../lib/tz";

type Range = "week" | "month" | "quarter";

const W = 560;

export function DashboardPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { prefs, timeZone } = usePrefs();
  const [range, setRange] = useState<Range>("week");

  const dayRanges = useMemo(() => {
    const now = new Date();
    const dayStart = startOfDay(now, timeZone);
    return { dayStart: dayStart.toISOString(), dayEnd: addDays(dayStart, 1, timeZone).toISOString(), weekEnd: addDays(dayStart, 7, timeZone).toISOString() };
  }, [timeZone]);

  const summary = useResource(() => api.analytics.summary(range), [range, timeZone, prefs?.week_start]);
  const tasks = useResource(() => api.tasks.list(), []);
  const inbox = useResource(() => api.inbox.list({ status: "pending_review" }), []);
  const today = useResource(() => api.calendar(dayRanges.dayStart, dayRanges.dayEnd), [dayRanges.dayStart]);

  const error = summary.error ?? tasks.error ?? today.error ?? inbox.error;
  const retry = () => {
    summary.reload();
    tasks.reload();
    today.reload();
    inbox.reload();
  };

  const s = summary.data;
  const inboxCount = inbox.data?.total ?? 0;
  const horizon = Date.parse(dayRanges.weekEnd);
  const dayEnd = Date.parse(dayRanges.dayEnd);
  const open = (tasks.data?.items ?? []).filter((x) => !x.parent_task_id && x.status !== "completed" && x.status !== "canceled");
  const todo = open
    .filter((x) => x.deadline_at && Date.parse(x.deadline_at) < dayEnd)
    .sort((a, b) => (a.deadline_at ?? "").localeCompare(b.deadline_at ?? ""));
  const due = open
    .filter((x) => x.deadline_at && Date.parse(x.deadline_at) >= dayEnd && Date.parse(x.deadline_at) < horizon)
    .sort((a, b) => (a.deadline_at ?? "").localeCompare(b.deadline_at ?? ""))
    .slice(0, 8);
  const agenda = [...(today.data?.items ?? [])].sort((a, b) => a.start_at.localeCompare(b.start_at));

  const onTime = s ? s.deadlines.met + s.deadlines.completed_late + s.deadlines.missed : 0;
  const rate = s && onTime > 0 ? Math.round((s.deadlines.met / onTime) * 100) : null;
  const rangeLabel = t(`dashboard.range.${range}`);

  return (
    <div className="space-y-6">
      <PageHeader description={t("dashboard.intro")} />

      {error ? <ErrorState error={error} onRetry={retry} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl<Range>
          aria-label={t("dashboard.rangeLabel")}
          value={range}
          onChange={setRange}
          options={[
            { value: "week", label: t("dashboard.range.week") },
            { value: "month", label: t("dashboard.range.month") },
            { value: "quarter", label: t("dashboard.range.quarter") },
          ]}
        />
        <Link
          to="/inbox"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-strong px-4 text-sm font-medium text-ink hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <Inbox aria-hidden="true" className="size-4" />
          {t("dashboard.inboxPill", { count: inbox.data ? inboxCount : 0 })}
        </Link>
      </div>

      <section aria-labelledby="today-h" className="space-y-3">
        <h2 id="today-h" className="text-lg font-semibold">
          {t("dashboard.today")}
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>{t("dashboard.todoToday")}</CardTitle>
          {tasks.data && todo.length === 0 ? <p className="mt-3 text-sm">{t("dashboard.todoEmpty")}</p> : null}
          <ul className="mt-3 divide-y divide-subtle" aria-label={t("dashboard.todoToday")}>
            {todo.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium" dir="auto">
                    {x.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {t("tasks.due")}: {x.deadline_at ? fmt.dayTime(x.deadline_at) : t("tasks.noDeadline")}
                  </p>
                </div>
                <AppStatusBadge status={toStatusKey(x.status)} />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>{t("dashboard.agenda")}</CardTitle>
          {today.data && agenda.length === 0 ? <p className="mt-3 text-sm">{t("dashboard.agendaEmpty")}</p> : null}
          <ul className="mt-3 divide-y divide-subtle" aria-label={t("dashboard.agenda")}>
            {agenda.map((e) => (
              <li key={`${e.kind}-${e.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium" dir="auto">
                    {e.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {e.all_day ? t("calendar.allDay") : fmt.timeRange(e.start_at, e.end_at)} ·{" "}
                    {t(e.kind === "deadline" ? "kind.deadline" : e.kind === "work_session" ? "kind.session" : "kind.appointment")}
                  </p>
                </div>
                <AppStatusBadge status={toStatusKey(e.status)} labelKey={statusLabelKey(e.status)} />
              </li>
            ))}
          </ul>
        </Card>

        </div>
      </section>

      <section aria-labelledby="stats-h" className="space-y-3">
        <h2 id="stats-h" className="text-lg font-semibold">
          {rangeLabel}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="dashboard-stats">
          <StatCard label={t("dashboard.statDone")} value={s ? fmt.num(s.tasks.completed) : "…"} icon={<CalendarCheck className="size-5" />} />
          <StatCard label={t("dashboard.statFocus")} value={s ? t("dashboard.hours", { n: fmt.num(s.time.actual_minutes / 60) }) : "…"} icon={<Clock className="size-5" />} />
          <StatCard label={t("dashboard.statMissed")} value={s ? fmt.num(s.time.missed_sessions) : "…"} hint={t("dashboard.statMissedHint")} icon={<TriangleAlert className="size-5" />} />
          <StatCard
            label={t("dashboard.statOnTime")}
            value={s ? (rate === null ? "—" : `${fmt.num(rate)}%`) : "…"}
            hint={rate === null && s ? t("dashboard.statOnTimeNone") : t("dashboard.statOnTimeHint")}
            icon={<CircleCheck className="size-5" />}
          />
        </div>
      </section>

      <Card>
          <CardTitle>{t("dashboard.due")}</CardTitle>
          {tasks.data && due.length === 0 ? <p className="mt-3 text-sm">{t("dashboard.dueEmpty")}</p> : null}
          <ul className="mt-3 divide-y divide-subtle" aria-label={t("dashboard.due")}>
            {due.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium" dir="auto">
                    {x.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {t("tasks.due")}: {x.deadline_at ? fmt.dayTime(x.deadline_at) : t("tasks.noDeadline")}
                  </p>
                </div>
                <AppStatusBadge status={toStatusKey(x.status)} />
              </li>
            ))}
          </ul>
      </Card>

      <QuickAdd onAdded={() => { tasks.reload(); summary.reload(); }} />

      {!s && !summary.error ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : null}
      {s ? <Charts s={s} /> : null}
    </div>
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
      <CardTitle>{t("dashboard.quickAdd")}</CardTitle>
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

function Charts({ s }: { s: AnalyticsSummary }) {
  const { t, i18n } = useTranslation();
  const mins = useMinutes();
  const rtl = i18n.dir() === "rtl";
  const lng = i18n.language === "he" ? "he-IL" : i18n.language;
  const dayLabel = (iso: string) => new Intl.DateTimeFormat(lng, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const orient = <T,>(xs: T[]): T[] => (rtl ? [...xs].reverse() : xs);

  // ---- planned vs done per day ----
  const daily = orient(s.daily);
  const dMax = Math.max(1, ...s.daily.map((d) => Math.max(d.planned_minutes, d.actual_minutes)));
  const H = 150;
  const slot = W / Math.max(1, daily.length);
  const tick = s.days <= 7 ? 1 : s.days <= 31 ? 5 : 15;

  return (
    <div className="grid gap-4" data-testid="dashboard-charts">
      <ChartCard
        title={t("dashboard.perDayTitle")}
        summary={t("dashboard.perDaySummary", { planned: mins(s.time.planned_minutes), done: mins(s.time.actual_minutes) })}
        legend={
          <>
            <Swatch cls={chartSwatch.planned} label={t("analytics.planned")} />
            <Swatch cls={chartSwatch.actual} label={t("analytics.actual")} />
          </>
        }
        table={
          <DataTable
            caption={t("dashboard.perDayTable")}
            head={[t("dashboard.day"), t("analytics.planned"), t("analytics.actual")]}
            rows={s.daily.map((d) => [dayLabel(d.day), mins(d.planned_minutes), mins(d.actual_minutes)])}
          />
        }
      >
        <svg viewBox={`0 0 ${W} ${H + 22}`} className="h-auto w-full" aria-hidden="true" focusable="false">
          <line x1={0} x2={W} y1={H} y2={H} className="stroke-strong" strokeWidth={1} />
          {daily.map((d, i) => {
            const bw = Math.max(1, slot / 2 - 1);
            const ph = (barPercent(d.planned_minutes, dMax) / 100) * (H - 8);
            const ah = (barPercent(d.actual_minutes, dMax) / 100) * (H - 8);
            return (
              <g key={d.day} transform={`translate(${slot * i} 0)`}>
                <rect x={0} y={H - ph} width={bw} height={ph} className={chart.planned} />
                <rect x={bw + 1} y={H - ah} width={bw} height={ah} className={chart.actual} />
                {i % tick === 0 ? (
                  <text x={slot / 2} y={H + 15} textAnchor="middle" className="fill-ink text-[10px]">
                    {s.days <= 7 ? new Intl.DateTimeFormat(lng, { weekday: "short", timeZone: "UTC" }).format(new Date(`${d.day}T00:00:00Z`)) : Number(d.day.slice(8))}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </ChartCard>

    </div>
  );
}
