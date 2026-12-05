import { api, type AnalyticsSummary } from "@time-manger/contracts";
import { Card, CardTitle, Input, PageHeader, SegmentedControl, StatCard } from "@time-manger/ui";
import { CalendarCheck, CircleAlert, Clock, Flame, Hourglass, Scale, TriangleAlert, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../components/common";
import { usePrefs } from "../data/prefs";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { barPercent, deadlineSegments, hourColumns, localDay, shiftDay } from "../lib/analytics";
import { chart, chartSwatch } from "../lib/tokens-pending";

type Range = "day" | "week";
const verdictIcon: Record<string, LucideIcon> = { under_estimated: TriangleAlert, over_estimated: Hourglass, accurate: CalendarCheck, unknown: CircleAlert };

function useMinutes() {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (total: number): string => {
    const r = Math.round(total);
    const h = Math.floor(r / 60);
    const m = r % 60;
    if (h === 0) return t("analytics.min", { n: fmt.num(m) });
    return m === 0 ? t("analytics.hour", { n: fmt.num(h) }) : t("analytics.hourMin", { h: fmt.num(h), m: fmt.num(m) });
  };
}

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-start text-sm">
        <caption className="mb-1 text-start text-sm font-semibold">{caption}</caption>
        <thead>
          <tr className="border-b border-subtle">
            {head.map((h) => (
              <th key={h} scope="col" className="p-2 text-start font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-subtle last:border-0">
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={c} scope="row" className="p-2 text-start font-medium">
                    {c}
                  </th>
                ) : (
                  <td key={i} className="p-2">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChartCard({ title, summary, table, children, legend }: { title: string; summary: string; table: ReactNode; children: ReactNode; legend?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Card className="space-y-3">
      <CardTitle>{title}</CardTitle>
      <figure className="space-y-2">
        <div role="img" aria-label={`${title}. ${summary}`}>
          {children}
        </div>
        {legend ? <figcaption className="flex flex-wrap gap-4 text-xs">{legend}</figcaption> : null}
      </figure>
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("analytics.showTable")}</summary>
        <div className="mt-2">{table}</div>
      </details>
    </Card>
  );
}

function Swatch({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={`size-3 rounded-sm ${cls}`} />
      {label}
    </span>
  );
}

export function AnalyticsPage() {
  const { t } = useTranslation();
  const { timeZone } = usePrefs();
  const [range, setRange] = useState<Range>("week");
  const today = useMemo(() => localDay(new Date(), timeZone), [timeZone]);
  const [date, setDate] = useState<string | null>(null);
  const day = date ?? today;
  const summary = useResource(() => api.analytics.summary(range, day), [range, day]);
  const s = summary.data;

  return (
    <div className="space-y-4">
      <PageHeader description={t("analytics.intro")} />
      <Card className="flex flex-wrap items-end gap-4">
        <SegmentedControl<Range>
          aria-label={t("analytics.range")}
          value={range}
          onChange={setRange}
          options={[
            { value: "day", label: t("analytics.rangeDay") },
            { value: "week", label: t("analytics.rangeWeek") },
          ]}
        />
        <div className="space-y-1">
          <label htmlFor="an-date" className="text-sm font-medium">
            {t("analytics.date")}
          </label>
          <Input id="an-date" type="date" className="w-auto" value={day} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button type="button" className="h-10 rounded-md border border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-accent-soft" onClick={() => setDate(shiftDay(day, range === "day" ? -1 : -7))}>
            {t("calendar.prev")}
          </button>
          <button type="button" className="h-10 rounded-md border border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-accent-soft" onClick={() => setDate(shiftDay(day, range === "day" ? 1 : 7))}>
            {t("calendar.next")}
          </button>
          <button type="button" className="h-10 rounded-md border border-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-accent-soft" onClick={() => setDate(null)}>
            {t("calendar.today")}
          </button>
        </div>
      </Card>

      {summary.error ? <ErrorState error={summary.error} onRetry={summary.reload} /> : null}
      {!s && !summary.error ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : null}
      {s ? <Summary s={s} /> : null}
    </div>
  );
}

function Summary({ s }: { s: AnalyticsSummary }) {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const mins = useMinutes();
  const rtl = i18n.dir() === "rtl";
  const titleId = useId();

  const time = [
    { key: "planned", value: s.time.planned_minutes, label: t("analytics.planned"), cls: chart.planned, swatch: chartSwatch.planned },
    { key: "actual", value: s.time.actual_minutes, label: t("analytics.actual"), cls: chart.actual, swatch: chartSwatch.actual },
    { key: "missed", value: s.time.missed_session_minutes, label: t("analytics.missedSessions"), cls: chart.missed, swatch: chartSwatch.missed },
  ];
  const timeMax = Math.max(...time.map((x) => x.value));
  const dl = deadlineSegments(s.deadlines);
  const dlLabel: Record<string, string> = { met: t("analytics.deadlineMet"), late: t("analytics.deadlineLate"), missed: t("analytics.deadlineMissed"), open: t("analytics.deadlineOpen") };
  const dlCls: Record<string, [string, string]> = { met: [chart.met, chartSwatch.met], late: [chart.late, chartSwatch.late], missed: [chart.missed, chartSwatch.missed], open: [chart.open, chartSwatch.open] };
  const dlTotal = dl.reduce((n, x) => n + x.value, 0);

  const hours = hourColumns(s.busiest_hours);
  const ordered = rtl ? [...hours].reverse() : hours;
  const hMax = Math.max(1, ...hours.map((h) => h.total));
  const W = 480;
  const H = 140;
  const colW = W / 24;
  const hourLabel = (h: number) => new Intl.DateTimeFormat(i18n.language === "he" ? "he-IL" : i18n.language, { hour: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1, h)));

  return (
    <div className="space-y-4" data-testid="analytics-summary">
      <p className="text-sm text-ink">{t("analytics.window", { tz: s.timezone, days: s.days, start: fmt.day(s.start_at), end: fmt.day(new Date(Date.parse(s.end_at) - 1)) })}</p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t("analytics.tasksCompleted")} value={fmt.num(s.tasks.completed)} icon={<CalendarCheck className="size-5" />} />
        <StatCard label={t("analytics.tasksDue")} value={fmt.num(s.tasks.due)} icon={<Clock className="size-5" />} />
        <StatCard label={t("analytics.tasksMissed")} value={fmt.num(s.tasks.missed)} hint={t("dashboard.statMissedHint")} icon={<TriangleAlert className="size-5" />} />
        <StatCard label={t("analytics.streak")} value={t("analytics.days", { count: s.streaks.current_days })} hint={t("analytics.longest", { count: s.streaks.longest_days })} icon={<Flame className="size-5" />} />
      </div>

      <ChartCard
        title={t("analytics.timeTitle")}
        summary={time.map((x) => `${x.label}: ${mins(x.value)}`).join("; ")}
        legend={time.map((x) => (
          <Swatch key={x.key} cls={x.swatch} label={x.label} />
        ))}
        table={
          <DataTable
            caption={t("analytics.timeTable")}
            head={[t("analytics.series"), t("analytics.duration")]}
            rows={[...time.map((x) => [x.label, mins(x.value)]), [t("analytics.sessionsCount"), t("analytics.sessionsDetail", { planned: s.time.planned_sessions, done: s.time.completed_sessions, missed: s.time.missed_sessions, canceled: s.time.canceled_sessions })]]}
          />
        }
      >
        <svg viewBox={`0 0 ${W} ${time.length * 34 + 6}`} className="h-auto w-full" aria-hidden="true" focusable="false">
          {time.map((x, i) => {
            const w = (barPercent(x.value, timeMax) / 100) * (W - 150);
            return (
              <g key={x.key} transform={`translate(0 ${i * 34 + 4})`}>
                <rect x={rtl ? W - w : 0} y={0} width={Math.max(w, x.value > 0 ? 2 : 0)} height={24} rx={3} className={x.cls} />
                <text x={rtl ? W - w - 6 : w + 6} y={17} textAnchor={rtl ? "end" : "start"} className="fill-ink text-[12px]">
                  {mins(x.value)}
                </text>
              </g>
            );
          })}
        </svg>
      </ChartCard>

      <ChartCard
        title={t("analytics.deadlinesTitle")}
        summary={dl.map((x) => `${dlLabel[x.key]}: ${x.value}`).join("; ")}
        legend={dl.map((x) => (
          <Swatch key={x.key} cls={dlCls[x.key]![1]} label={`${dlLabel[x.key]} (${x.value})`} />
        ))}
        table={<DataTable caption={t("analytics.deadlinesTable")} head={[t("analytics.series"), t("analytics.count")]} rows={[...dl.map((x) => [dlLabel[x.key]!, String(x.value)]), [t("analytics.total"), String(s.deadlines.total)]]} />}
      >
        {dlTotal === 0 ? (
          <p className="text-sm text-ink-muted">{t("analytics.noDeadlines")}</p>
        ) : (
          <svg viewBox={`0 0 ${W} 40`} className="h-auto w-full" aria-hidden="true" focusable="false">
            {(() => {
              let x = 0;
              return dl.map((seg) => {
                const w = (seg.value / dlTotal) * W;
                const px = rtl ? W - x - w : x;
                x += w;
                return w > 0 ? (
                  <g key={seg.key}>
                    <rect x={px} y={4} width={w} height={32} className={dlCls[seg.key]![0]} />
                  </g>
                ) : null;
              });
            })()}
          </svg>
        )}
      </ChartCard>

      <ChartCard
        title={t("analytics.hoursTitle")}
        summary={
          s.busiest_hours.top.length > 0
            ? t("analytics.hoursTop", { list: s.busiest_hours.top.map((h) => `${hourLabel(h)} (${mins(hours[h]?.total ?? 0)})`).join(", ") })
            : t("analytics.hoursNone")
        }
        legend={
          <>
            <Swatch cls={chartSwatch.planned} label={t("analytics.workSessions")} />
            <Swatch cls={chartSwatch.open} label={t("analytics.events")} />
          </>
        }
        table={
          <DataTable
            caption={t("analytics.hoursTable")}
            head={[t("analytics.hourCol"), t("analytics.workSessions"), t("analytics.events"), t("analytics.total")]}
            rows={hours.filter((h) => h.total > 0).map((h) => [hourLabel(h.hour), mins(h.work), mins(h.event), mins(h.total)])}
          />
        }
      >
        <svg viewBox={`0 0 ${W} ${H + 22}`} className="h-auto w-full" aria-hidden="true" focusable="false">
          <line x1={0} x2={W} y1={H} y2={H} className="stroke-strong" strokeWidth={1} />
          {ordered.map((h, i) => {
            const wh = (h.work / hMax) * (H - 8);
            const eh = (h.event / hMax) * (H - 8);
            return (
              <g key={h.hour} transform={`translate(${i * colW + 2} 0)`}>
                <rect x={0} y={H - wh} width={colW - 4} height={wh} className={chart.planned} />
                <rect x={0} y={H - wh - eh} width={colW - 4} height={eh} className={chart.open} />
                {h.hour % 3 === 0 ? (
                  <text x={(colW - 4) / 2} y={H + 15} textAnchor="middle" className="fill-ink text-[10px]">
                    {h.hour}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </ChartCard>

      <Card className="space-y-3" aria-labelledby={titleId}>
        <CardTitle id={titleId} className="flex items-center gap-2">
          <Scale aria-hidden="true" className="size-5" />
          {t("analytics.estimateTitle")}
        </CardTitle>
        <p className="text-sm">{t("analytics.estimateText")}</p>
        <DataTable
          caption={t("analytics.estimateTable")}
          head={[t("tasks.category"), t("analytics.tasks"), t("analytics.estimated"), t("analytics.actual"), t("analytics.ratio"), t("analytics.verdict")]}
          rows={[...s.estimate_accuracy.categories, { ...s.estimate_accuracy.overall, category: "__overall__" }].map((c) => [
            c.category === "__overall__" ? t("analytics.overall") : (c.category ?? t("analytics.uncategorized")),
            String(c.tasks),
            mins(c.estimated_minutes),
            mins(c.actual_minutes),
            c.ratio === null ? "—" : `${Math.round(c.ratio * 100)}%`,
            t(`analytics.verdictName.${c.verdict}`),
          ])}
        />
        <ul className="flex flex-wrap gap-3 text-xs">
          {(["under_estimated", "over_estimated", "accurate", "unknown"] as const).map((v) => {
            const Icon = verdictIcon[v]!;
            return (
              <li key={v} className="flex items-center gap-1.5">
                <Icon aria-hidden="true" className="size-3.5" />
                {t(`analytics.verdictName.${v}`)}: {t(`analytics.verdictHelp.${v}`)}
              </li>
            );
          })}
        </ul>
        {s.estimate_accuracy.without_sessions > 0 ? <p className="text-xs">{t("analytics.withoutSessions", { count: s.estimate_accuracy.without_sessions })}</p> : null}
      </Card>
    </div>
  );
}
