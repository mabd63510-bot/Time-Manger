import { taskStatuses } from "@time-manger/design-tokens";
import { Card, CardTitle, CategoryChip, EmptyState, Label, PageHeader, PriorityIndicator } from "@time-manger/ui";
import { ListChecks } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppStatusBadge } from "../components/AppStatusBadge";
import { demoTasks } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

const selectCls =
  "h-10 w-full rounded-md border border-strong bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function TasksPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [category, setCategory] = useState("all");
  const [deadline, setDeadline] = useState("all");
  const tasks = useMemo(() => demoTasks(), []);

  const shown = useMemo(() => {
    const now = new Date();
    const week = new Date(now.getTime() + 7 * 86400000);
    return tasks
      .filter((x) => status === "all" || x.status === status)
      .filter((x) => priority === "all" || x.priority === priority)
      .filter((x) => category === "all" || x.category === category)
      .filter((x) => {
        if (deadline === "overdue") return x.due < now && x.status !== "completed";
        if (deadline === "week") return x.due >= now && x.due <= week;
        if (deadline === "later") return x.due > week;
        return true;
      })
      .sort((a, b) => a.due.getTime() - b.due.getTime());
  }, [tasks, status, priority, category, deadline]);

  const filters: { id: string; label: string; value: string; set: (v: string) => void; options: string[]; prefix: string }[] = [
    { id: "f-status", label: t("tasks.status"), value: status, set: setStatus, options: [...taskStatuses], prefix: "status" },
    { id: "f-priority", label: t("tasks.priority"), value: priority, set: setPriority, options: ["high", "medium", "low"], prefix: "priority" },
    { id: "f-category", label: t("tasks.category"), value: category, set: setCategory, options: ["study", "work", "personal", "health"], prefix: "category" },
    { id: "f-deadline", label: t("tasks.due"), value: deadline, set: setDeadline, options: ["overdue", "week", "later"], prefix: "deadlineFilter" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader description={t("tasks.intro")} />

      <Card>
        <CardTitle as="h2">{t("tasks.filters")}</CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {filters.map((f) => (
            <div key={f.id} className="space-y-1">
              <Label htmlFor={f.id}>{f.label}</Label>
              <select id={f.id} className={selectCls} value={f.value} onChange={(e) => f.set(e.target.value)}>
                <option value="all">{t("common.all")}</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {t(`${f.prefix}.${o}`)}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </Card>

      {shown.length === 0 ? (
        <EmptyState icon={<ListChecks className="size-8" />} title={t("tasks.emptyTitle")} description={t("tasks.emptyText")} />
      ) : (
        <ul className="space-y-3" aria-label={t("nav.tasks")}>
          {shown.map((x) => (
            <li key={x.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle as="h2" className="min-w-0 text-base" >
                    <span dir="auto">{x.title}</span>
                  </CardTitle>
                  <AppStatusBadge status={x.status} />
                </div>
                <dl className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <dt className="text-ink-muted">{t("tasks.priority")}</dt>
                    <dd>
                      <PriorityIndicator level={x.priority} label={t(`priority.${x.priority}`)} />
                    </dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="text-ink-muted">{t("tasks.category")}</dt>
                    <dd>
                      <CategoryChip label={t(`category.${x.category}`)} />
                    </dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="text-ink-muted">{t("tasks.due")}</dt>
                    <dd>{fmt.dayTime(x.due)}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="text-ink-muted">{t("tasks.estimate")}</dt>
                    <dd>{t("tasks.minutes", { n: x.estimateMin })}</dd>
                  </div>
                  <div className="flex items-center gap-2">
                    <dt className="text-ink-muted">{t("tasks.sessions")}</dt>
                    <dd>{fmt.num(x.sessions.length)}</dd>
                  </div>
                </dl>

                {x.sessions.length > 0 ? (
                  <div className="mt-3 border-t border-subtle pt-3">
                    <h3 className="text-sm font-semibold">{t("tasks.workSessions")}</h3>
                    <ul className="mt-2 space-y-2">
                      {x.sessions.map((s) => (
                        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>
                            {fmt.day(s.start)} · {fmt.timeRange(s.start, s.end)}
                          </span>
                          <AppStatusBadge status={s.status} />
                        </li>
                      ))}
                    </ul>
                    {x.sessions.some((s) => s.status === "missed") && x.status !== "missed" ? (
                      <p className="mt-2 text-xs text-ink-muted">{t("tasks.missedSessionNote")}</p>
                    ) : null}
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
