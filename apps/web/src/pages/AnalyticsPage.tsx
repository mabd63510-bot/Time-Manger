import { Card, CardTitle, PageHeader, StatCard, Tabs, TabsContent, TabsList, TabsTrigger } from "@time-manger/ui";
import { Clock, Percent, Target } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DemoBadge } from "../components/common";
import { categoryMinutes, weeklyMinutes } from "../demo/data";
import { intlLocale } from "../i18n";
import { useFormat } from "../i18n/useFormat";

function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <div className="mt-4 overflow-x-auto">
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

export function AnalyticsPage() {
  const { t, i18n } = useTranslation();
  const fmt = useFormat();
  const wd = new Intl.DateTimeFormat(intlLocale(i18n.language), { weekday: "short" });
  const dayName = (d: number) => wd.format(new Date(2024, 0, 7 + d)); // 2024-01-07 is a Sunday
  const max = Math.max(...weeklyMinutes.map((d) => d.planned));
  const plannedTotal = weeklyMinutes.reduce((n, d) => n + d.planned, 0);
  const doneTotal = weeklyMinutes.reduce((n, d) => n + d.done, 0);
  const rate = Math.round((doneTotal / plannedTotal) * 100);
  const catMax = Math.max(...categoryMinutes.map((c) => c.minutes));
  const summary = weeklyMinutes
    .map((d) => `${dayName(d.day)}: ${t("analytics.chartItem", { done: d.done, planned: d.planned })}`)
    .join("; ");

  return (
    <div className="space-y-4">
      <PageHeader description={t("analytics.intro")} actions={<DemoBadge />} />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={t("analytics.planned")} value={t("dashboard.hours", { n: fmt.num(plannedTotal / 60) })} icon={<Target className="size-5" />} />
        <StatCard label={t("analytics.completed")} value={t("dashboard.hours", { n: fmt.num(doneTotal / 60) })} icon={<Clock className="size-5" />} />
        <StatCard label={t("analytics.rate")} value={`${fmt.num(rate)}%`} icon={<Percent className="size-5" />} />
      </div>

      <Tabs defaultValue="time">
        <TabsList aria-label={t("analytics.views")}>
          <TabsTrigger value="time">{t("analytics.tabTime")}</TabsTrigger>
          <TabsTrigger value="category">{t("analytics.tabCategory")}</TabsTrigger>
        </TabsList>

        <TabsContent value="time">
          <Card>
            <CardTitle>{t("analytics.timeTitle")}</CardTitle>
            <figure className="mt-3">
              <div role="img" aria-label={`${t("analytics.timeTitle")}. ${summary}`} className="flex h-44 items-end gap-2 border-b border-strong">
                {weeklyMinutes.map((d) => (
                  <div key={d.day} className="flex h-full flex-1 items-end justify-center gap-1">
                    <div className="w-1/3 max-w-6 rounded-t-sm border border-accent bg-accent-soft" style={{ height: `${(d.planned / max) * 100}%` }} />
                    <div className="w-1/3 max-w-6 rounded-t-sm bg-accent" style={{ height: `${(d.done / max) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div aria-hidden="true" className="mt-1 flex gap-2 text-xs">
                {weeklyMinutes.map((d) => (
                  <span key={d.day} className="flex-1 text-center">
                    {dayName(d.day)}
                  </span>
                ))}
              </div>
              <figcaption className="mt-3 flex flex-wrap gap-4 text-xs">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm border border-accent bg-accent-soft" />
                  {t("analytics.planned")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-3 rounded-sm bg-accent" />
                  {t("analytics.completed")}
                </span>
              </figcaption>
            </figure>
            <DataTable
              caption={t("analytics.tableCaption")}
              head={[t("analytics.day"), t("analytics.planned"), t("analytics.completed")]}
              rows={weeklyMinutes.map((d) => [dayName(d.day), t("tasks.minutes", { n: d.planned }), t("tasks.minutes", { n: d.done })])}
            />
          </Card>
        </TabsContent>

        <TabsContent value="category">
          <Card>
            <CardTitle>{t("analytics.categoryTitle")}</CardTitle>
            <div role="img" aria-label={`${t("analytics.categoryTitle")}. ${categoryMinutes.map((c) => `${t(`category.${c.category}`)}: ${t("tasks.minutes", { n: c.minutes })}`).join("; ")}`} className="mt-3 space-y-2">
              {categoryMinutes.map((c) => (
                <div key={c.category} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0">{t(`category.${c.category}`)}</span>
                  <div className="h-4 flex-1 rounded-sm bg-canvas">
                    <div className="h-full rounded-sm bg-accent" style={{ width: `${(c.minutes / catMax) * 100}%` }} />
                  </div>
                  <span className="w-20 shrink-0 text-end">{t("tasks.minutes", { n: c.minutes })}</span>
                </div>
              ))}
            </div>
            <DataTable
              caption={t("analytics.tableCaptionCategory")}
              head={[t("tasks.category"), t("analytics.completed")]}
              rows={categoryMinutes.map((c) => [t(`category.${c.category}`), t("tasks.minutes", { n: c.minutes })])}
            />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
