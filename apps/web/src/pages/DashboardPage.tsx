import { api } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Label, PageHeader, StatCard } from "@time-manger/ui";
import { CalendarCheck, Clock, Inbox, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AppStatusBadge } from "../components/AppStatusBadge";
import { DemoBadge, ErrorState } from "../components/common";
import { usePrefs } from "../data/prefs";
import { useResource } from "../data/useResource";
import { demoInbox } from "../demo/data";
import { useFormat } from "../i18n/useFormat";
import { addDays, instantToWall, startOfDay } from "../lib/tz";
import { statusLabelKey, toStatusKey } from "../lib/status";

const FIRST_DAY = { sunday: 0, monday: 1, saturday: 6 } as const;

export function DashboardPage() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { prefs, timeZone } = usePrefs();
  const inboxCount = useMemo(() => demoInbox().length, []);

  const ranges = useMemo(() => {
    const now = new Date();
    const dayStart = startOfDay(now, timeZone);
    const weekday = instantToWall(now, timeZone).getUTCDay();
    const back = (weekday - FIRST_DAY[prefs?.week_start ?? "monday"] + 7) % 7;
    const weekStart = addDays(dayStart, -back, timeZone);
    return {
      dayStart: dayStart.toISOString(),
      dayEnd: addDays(dayStart, 1, timeZone).toISOString(),
      weekStart: weekStart.toISOString(),
      weekEnd: addDays(weekStart, 7, timeZone).toISOString(),
    };
  }, [timeZone, prefs?.week_start]);

  const tasks = useResource(() => api.tasks.list(), []);
  const today = useResource(() => api.calendar(ranges.dayStart, ranges.dayEnd), [ranges.dayStart]);
  const week = useResource(() => api.calendar(ranges.weekStart, ranges.weekEnd), [ranges.weekStart]);

  const error = tasks.error ?? today.error ?? week.error;
  const retry = () => {
    tasks.reload();
    today.reload();
    week.reload();
  };

  const all = (tasks.data?.items ?? []).filter((x) => !x.parent_task_id);
  const done = all.filter((x) => x.status === "completed").length;
  const due = all
    .filter((x) => x.kind === "assignment" && x.status !== "completed" && x.status !== "canceled")
    .sort((a, b) => (a.deadline_at ?? "9999").localeCompare(b.deadline_at ?? "9999"));
  const agenda = [...(today.data?.items ?? [])].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const sessions = (week.data?.items ?? []).filter((i) => i.kind === "work_session");
  const missedSessions = sessions.filter((s) => s.status === "missed").length;
  const focusMin = sessions
    .filter((s) => s.status === "completed")
    .reduce((n, s) => n + (Date.parse(s.end_at) - Date.parse(s.start_at)) / 60000, 0);
  const ready = tasks.data !== null && today.data !== null && week.data !== null;

  return (
    <div className="space-y-6">
      <PageHeader description={t("dashboard.intro")} />

      {error ? <ErrorState error={error} onRetry={retry} /> : null}

      <section aria-labelledby="stats-h" className="space-y-3">
        <h2 id="stats-h" className="text-lg font-semibold">
          {t("dashboard.weekly")}
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("dashboard.statDone")} value={ready ? `${done}/${all.length}` : "…"} icon={<CalendarCheck className="size-5" />} />
          <StatCard
            label={t("dashboard.statFocus")}
            value={ready ? t("dashboard.hours", { n: fmt.num(focusMin / 60) }) : "…"}
            icon={<Clock className="size-5" />}
          />
          <StatCard
            label={t("dashboard.statMissed")}
            value={ready ? fmt.num(missedSessions) : "…"}
            hint={t("dashboard.statMissedHint")}
            icon={<TrendingUp className="size-5" />}
          />
          <div className="space-y-1">
            <StatCard
              label={t("dashboard.statInbox")}
              value={fmt.num(inboxCount)}
              hint={t("dashboard.statInboxHint")}
              icon={<Inbox className="size-5" />}
            />
            <DemoBadge />
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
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

        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t("dashboard.inbox")}</CardTitle>
            <DemoBadge />
          </div>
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
