import { api, type CheckInAnswerIn, type CheckInItem } from "@time-manger/contracts";
import { Button, Card, cn } from "@time-manger/ui";
import { ArrowRight, CalendarDays, Check, CheckCheck, CircleCheck, History, ListTodo, Repeat, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePrefs } from "../data/prefs";
import { useResource } from "../data/useResource";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { addDays, startOfDay } from "../lib/tz";
import { InlineError } from "./common";

type Answer = CheckInAnswerIn["answer"];
const UNDO_MS = 4000;
const LATER_KEY = "tm.checkin.later";

function itemKey(i: CheckInItem): string {
  return `${i.kind}:${i.id}:${i.occurrence_start ?? ""}`;
}

/** "Later" hides the card until tomorrow. */
function hiddenToday(dayStart: string): boolean {
  try {
    return localStorage.getItem(LATER_KEY) === dayStart;
  } catch {
    return false;
  }
}

/**
 * "Since your last visit": past events (each occurrence) and missed tasks that still need an
 * answer. An answer waits a few seconds (so it can be undone) and is then sent.
 */
export function CheckInCard({ onChanged }: { onChanged?: () => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const list = useResource(() => api.checkIn.list(), []);
  const dayStart = startOfDay(new Date(), timeZone);
  const [later, setLater] = useState(() => hiddenToday(dayStart.toISOString()));
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Map<string, CheckInAnswerIn>>(new Map());
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const batch = [...queue.current.values()];
    queue.current.clear();
    if (!batch.length) return;
    try {
      await api.checkIn.answer({ answers: batch });
      onChanged?.();
    } catch (ex) {
      setError(apiErrorText(t, ex));
      list.reload();
      setAnswers({});
    }
  }, [list, onChanged, t]);

  // Send what is still waiting when the user leaves Home.
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);
  useEffect(() => () => void flushRef.current(), []);

  function answer(items: CheckInItem[], a: Answer | ((i: CheckInItem) => Answer)) {
    setError(null);
    const next: Record<string, Answer> = {};
    for (const i of items) {
      const value = typeof a === "function" ? a(i) : a;
      next[itemKey(i)] = value;
      queue.current.set(itemKey(i), { kind: i.kind, id: i.id, answer: value, ...(i.kind === "event" ? { occurrence_start: i.occurrence_start } : {}) });
    }
    setAnswers((s) => ({ ...s, ...next }));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), UNDO_MS);
  }

  function undo(i: CheckInItem) {
    queue.current.delete(itemKey(i));
    setAnswers((s) => {
      const rest = { ...s };
      delete rest[itemKey(i)];
      return rest;
    });
  }

  const items = list.data?.items ?? [];
  const open = items.filter((i) => !answers[itemKey(i)]);
  if (later || list.error || !list.data || items.length === 0) return null;
  // Everything answered and sent: the card goes away on the next visit.

  const yesterday = addDays(dayStart, -1, timeZone);
  function whenText(i: CheckInItem): string {
    const start = new Date(i.start_at);
    const day = start >= dayStart ? t("checkIn.today") : start >= yesterday ? t("checkIn.yesterday") : fmt.day(start);
    if (i.kind === "task") return t("checkIn.taskDue", { when: `${day} ${fmt.time(start)}` });
    if (i.all_day) return `${day} · ${t("checkIn.allDay")}`;
    return `${day} · ${i.end_at ? fmt.timeRange(start, i.end_at) : fmt.time(start)}`;
  }

  const answeredText: Record<Answer, (i: CheckInItem) => string> = {
    done: (i) => (i.kind === "event" ? t("checkIn.answeredAttended") : t("checkIn.answeredDone")),
    skipped: () => t("checkIn.answeredSkipped"),
    today: () => t("checkIn.answeredToday"),
  };

  return (
    <Card className="space-y-3" data-testid="checkin-card">
      <section aria-labelledby="checkin-h" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="checkin-h" className="flex items-center gap-2 text-lg font-semibold">
            <History aria-hidden="true" className="size-5 text-accent" />
            {t("checkIn.title")}
          </h2>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void flush();
                try {
                  localStorage.setItem(LATER_KEY, dayStart.toISOString());
                } catch {
                  /* private mode: hide for this visit only */
                }
                setLater(true);
              }}
            >
              {t("checkIn.later")}
            </Button>
            {open.length > 0 ? (
              <Button size="sm" data-testid="checkin-all" onClick={() => answer(open, "done")}>
                <CheckCheck aria-hidden="true" className="size-4" />
                {t("checkIn.allDone")}
              </Button>
            ) : null}
          </div>
        </div>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {open.length ? t("checkIn.intro", { n: open.length }) : t("checkIn.allAnswered")}
        </p>
        {error ? <InlineError>{error}</InlineError> : null}

        <ul className="space-y-2" aria-label={t("checkIn.title")}>
          {items.map((i) => {
            const a = answers[itemKey(i)];
            const Icon = i.kind === "task" ? ListTodo : i.repeats ? Repeat : CalendarDays;
            return (
              <li key={itemKey(i)} data-testid="checkin-item" className={cn("flex flex-wrap items-center gap-3 rounded-lg border border-subtle p-3", a && "bg-canvas")}>
                {a ? <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-status-completed" /> : <Icon aria-hidden="true" className="size-5 shrink-0 text-accent" />}
                <div className="min-w-40 flex-1">
                  <p className={cn("font-semibold", a && "text-ink-muted line-through")} dir="auto">
                    {i.title}
                    {i.repeats && !a ? <span className="ms-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">{i.kind === "task" ? t("checkIn.repeatingTask") : t("checkIn.repeats")}</span> : null}
                  </p>
                  {a ? (
                    <p className="text-xs text-status-completed">
                      {answeredText[a](i)} ·{" "}
                      <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => undo(i)}>
                        {t("checkIn.undo")}
                      </button>
                    </p>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      {whenText(i)}
                      {i.kind === "event" && i.repeats ? ` · ${t("checkIn.onlyThisDate")}` : ""}
                    </p>
                  )}
                </div>
                {a ? null : (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => answer([i], "done")}>
                      <Check aria-hidden="true" className="size-4" />
                      {i.kind === "event" ? t("checkIn.attended") : t("checkIn.done")}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => answer([i], "skipped")}>
                      <X aria-hidden="true" className="size-4" />
                      {t("checkIn.didntHappen")}
                    </Button>
                    {i.kind === "task" ? (
                      <Button size="sm" variant="secondary" className="border-accent text-accent" onClick={() => answer([i], "today")}>
                        <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
                        {t("checkIn.moveToday")}
                      </Button>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
