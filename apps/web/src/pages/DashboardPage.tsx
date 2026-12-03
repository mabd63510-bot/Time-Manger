import { Button, Card, CardTitle, Input, Label, PageHeader, StatCard } from "@time-manger/ui";
import { CalendarCheck, Clock, Inbox, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AppStatusBadge } from "../components/AppStatusBadge";
import { demoCalendarEvents, demoInbox, demoTasks } from "../demo/data";
import { useFormat } from "../i18n/useFormat";

function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

export function DashboardPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { agenda, due, inboxCount, done, total, missedSessions, focusMin } = useMemo(() => {
    const now = new Date();
    const tasks = demoTasks();
    const sessions = tasks.flatMap((x) => x.sessions);
    return {
      agenda: demoCalendarEvents()
        .filter((e) => !e.allDay && sameDay(e.start, now))
        .sort((a, b) => a.start.getTime() - b.start.getTime()),
      due: tasks
        .filter((x) => x.kind === "assignment" && x.status !== "completed")
        .sort((a, b) => a.due.getTime() - b.due.getTime()),
      inboxCount: demoInbox().length,
      done: tasks.filter((x) => x.status === "completed").length,
      total: tasks.length,
      missedSessions: sessions.filter((s) => s.status === "missed").length,
      focusMin: sessions
        .filter((s) => s.status === "completed")
        .reduce((n, s) => n + (s.end.getTime() - s.start.getTime()) / 60000, 0),
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader description={t("dashboard.intro")} />

      <section aria-labelledby="stats-h" className="space-y-3">
        <h2 id="stats-h" className="text-lg font-semibold">
          {t("dashboard.weekly")}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label={t("dashboard.statDone")}
            value={`${done}/${total}`}
            icon={<CalendarCheck className="size-5" />}
          />
          <StatCard
            label={t("dashboard.statFocus")}
            value={t("dashboard.hours", { n: fmt.num(focusMin / 60) })}
            icon={<Clock className="size-5" />}
          />
          <StatCard
            label={t("dashboard.statMissed")}
            value={fmt.num(missedSessions)}
            hint={t("dashboard.statMissedHint")}
            icon={<TrendingUp className="size-5" />}
          />
          <StatCard
            label={t("dashboard.statInbox")}
            value={fmt.num(inboxCount)}
            hint={t("dashboard.statInboxHint")}
            icon={<Inbox className="size-5" />}
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>{t("dashboard.agenda")}</CardTitle>
          <ul className="mt-3 divide-y divide-subtle">
            {agenda.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium" dir="auto">
                    {e.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {e.end ? fmt.timeRange(e.start, e.end) : fmt.time(e.start)} · {t(`kind.${e.kind}`)}
                  </p>
                </div>
                <AppStatusBadge status={e.status} />
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>{t("dashboard.due")}</CardTitle>
          <ul className="mt-3 divide-y divide-subtle">
            {due.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium" dir="auto">
                    {x.title}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {t("tasks.due")}: {fmt.dayTime(x.due)}
                  </p>
                </div>
                <AppStatusBadge status={x.status} />
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>{t("dashboard.inbox")}</CardTitle>
          <p className="mt-2 text-sm">{t("dashboard.inboxText", { count: inboxCount })}</p>
          <Link
            to="/inbox"
            className="mt-3 inline-flex h-10 items-center rounded-md border border-strong px-4 text-sm font-medium text-ink hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t("dashboard.openInbox")}
          </Link>
        </Card>

        <Card>
          <CardTitle>{t("dashboard.quickAdd")}</CardTitle>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => e.preventDefault()}>
            <div className="min-w-48 flex-1 space-y-1">
              <Label htmlFor="quick-add">{t("dashboard.quickAddLabel")}</Label>
              <Input id="quick-add" disabled aria-describedby="quick-add-hint" placeholder={t("dashboard.quickAddPlaceholder")} />
            </div>
            <Button disabled>{t("common.add")}</Button>
          </form>
          <p id="quick-add-hint" className="mt-2 text-xs text-ink-muted">
            {t("common.availablePhase4")}
          </p>
        </Card>
      </div>
    </div>
  );
}
