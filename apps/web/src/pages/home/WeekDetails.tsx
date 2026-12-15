import { api, type AnalyticsSummary } from "@time-manger/contracts";
import { SegmentedControl, StatCard } from "@time-manger/ui";
import { CalendarCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChartCard, DataTable, Swatch } from "../../components/charts";
import { ErrorState } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { useResource } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { useMinutes } from "../../i18n/useMinutes";
import { barPercent } from "../../lib/analytics";
import { chart, chartSwatch } from "../../lib/tokens-pending";

type Range = "week" | "month" | "quarter";

const W = 560;

/**
 * More numbers, opened from Home's This week tile (the Analytics page was removed, 2026-12-15): a week,
 * month or three months, with planned vs done per day.
 */
export function WeekDetails() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { prefs, timeZone } = usePrefs();
  const [range, setRange] = useState<Range>("week");
  const summary = useResource(() => api.analytics.summary(range), [range, timeZone, prefs?.week_start]);
  const s = summary.data;
  return (
    <div className="space-y-4" data-testid="week-details">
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
      {summary.error ? <ErrorState error={summary.error} onRetry={summary.reload} /> : null}
      <section aria-labelledby="stats-h" className="space-y-3">
        <h3 id="stats-h" className="text-base font-semibold">
          {t(`dashboard.range.${range}`)}
        </h3>
        <div className="grid grid-cols-2 gap-3" data-testid="dashboard-stats">
          <StatCard label={t("dashboard.statDone")} value={s ? fmt.num(s.tasks.completed) : "…"} icon={<CalendarCheck className="size-5" />} />
          <StatCard label={t("dashboard.statMissed")} value={s ? fmt.num(s.time.missed_sessions) : "…"} hint={t("dashboard.statMissedHint")} icon={<TriangleAlert className="size-5" />} />
        </div>
      </section>
      {!s && !summary.error ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : null}
      {s ? <Charts s={s} /> : null}
    </div>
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
