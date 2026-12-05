import { ApiError, api, TimeOfDayValues, type SuggestOut, type TaskOut, type TimeOfDay } from "@time-manger/contracts";
import { Button, Dialog, Input, Select, cn } from "@time-manger/ui";
import { Ban, CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { validationMessages } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { apiErrorText } from "../../lib/apiError";
import { conflictsOf, type ConflictInfo } from "../../lib/conflicts";
import { ConflictList } from "../calendar/ScheduleDialogs";

const statusMeta: Record<SuggestOut["status"], { icon: LucideIcon; cls: string }> = {
  complete: { icon: CircleCheck, cls: "bg-status-completed-soft text-status-completed" },
  partial: { icon: TriangleAlert, cls: "bg-status-pending-soft text-status-pending" },
  infeasible: { icon: Ban, cls: "bg-status-missed-soft text-status-missed" },
  nothing_to_schedule: { icon: Info, cls: "bg-status-event-soft text-status-event" },
};

export function SuggestDialog({ task, onClose, onCreated }: { task: TaskOut | null; onClose: () => void; onCreated: (count: number) => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={task !== null} onClose={onClose} title={t("suggest.title")} description={task ? task.title : ""} className="w-[min(40rem,calc(100vw-1.5rem))]">
      {task ? <SuggestBody key={task.id} task={task} onClose={onClose} onCreated={onCreated} /> : null}
    </Dialog>
  );
}

function SuggestBody({ task, onClose, onCreated }: { task: TaskOut; onClose: () => void; onCreated: (count: number) => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [remaining, setRemaining] = useState("");
  const [minSession, setMinSession] = useState("30");
  const [maxSession, setMaxSession] = useState("120");
  const [tod, setTod] = useState<TimeOfDay>("any");
  const [result, setResult] = useState<SuggestOut | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [conflicts, setConflicts] = useState<ConflictInfo[] | null>(null);

  async function suggest(e: FormEvent) {
    e.preventDefault();
    setErrors([]);
    setConflicts(null);
    const nums = { min: Number(minSession), max: Number(maxSession), rem: remaining.trim() === "" ? null : Number(remaining) };
    if (!Number.isInteger(nums.min) || !Number.isInteger(nums.max) || nums.min < 5 || nums.max < nums.min) return setErrors([t("suggest.errSession")]);
    if (nums.rem !== null && (!Number.isInteger(nums.rem) || nums.rem < 1)) return setErrors([t("tasks.form.errEstimate")]);
    setBusy(true);
    try {
      const r = await api.schedule.suggest({
        task_id: task.id,
        min_session_minutes: nums.min,
        max_session_minutes: nums.max,
        preferred_time_of_day: tod,
        ...(nums.rem !== null ? { remaining_minutes: nums.rem } : {}),
      });
      setResult(r);
      setPicked(new Set(r.proposals.map((_, i) => i)));
    } catch (ex) {
      setResult(null);
      setErrors(ex instanceof ApiError && ex.code === "validation_error" ? validationMessages(ex) : [apiErrorText(t, ex)]);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!result) return;
    const sessions = result.proposals.filter((_, i) => picked.has(i)).map((p) => ({ start_at: p.start_at, end_at: p.end_at }));
    if (sessions.length === 0) return;
    setBusy(true);
    setErrors([]);
    setConflicts(null);
    try {
      const out = await api.schedule.confirm({ task_id: task.id, sessions });
      onCreated(out.created.length);
    } catch (ex) {
      const c = conflictsOf(ex);
      if (c) {
        setConflicts(c);
        setErrors([t("suggest.conflictText")]);
      } else setErrors([apiErrorText(t, ex)]);
    } finally {
      setBusy(false);
    }
  }

  const meta = result ? statusMeta[result.status] : null;
  const Icon = meta?.icon ?? Info;
  const inf = result?.infeasibility ?? null;

  return (
    <div className="space-y-4">
      <p className="text-sm">{t("suggest.intro")}</p>
      <form className="grid gap-3 sm:grid-cols-2" noValidate onSubmit={(e) => void suggest(e)}>
        <Field id="sg-remaining" label={t("suggest.remaining")} hint={task.estimated_minutes ? t("suggest.remainingHint", { n: task.estimated_minutes }) : t("suggest.remainingNeeded")}>
          <Input id="sg-remaining" inputMode="numeric" value={remaining} onChange={(e) => setRemaining(e.target.value)} />
        </Field>
        <Field id="sg-tod" label={t("suggest.tod")}>
          <Select id="sg-tod" value={tod} onChange={(e) => setTod(e.target.value as TimeOfDay)}>
            {TimeOfDayValues.map((v) => (
              <option key={v} value={v}>
                {t(`suggest.todName.${v}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="sg-min" label={t("suggest.min")}>
          <Input id="sg-min" inputMode="numeric" value={minSession} onChange={(e) => setMinSession(e.target.value)} />
        </Field>
        <Field id="sg-max" label={t("suggest.max")}>
          <Input id="sg-max" inputMode="numeric" value={maxSession} onChange={(e) => setMaxSession(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" variant="secondary" disabled={busy}>
            {t("suggest.run")}
          </Button>
        </div>
      </form>

      {errors.length > 0 ? (
        <InlineError>
          {errors.map((m) => (
            <span key={m} className="block">
              {m}
            </span>
          ))}
        </InlineError>
      ) : null}
      {conflicts ? <ConflictList conflicts={conflicts} /> : null}

      {result ? (
        <section aria-label={t("suggest.result")} className="space-y-3" data-testid="suggest-result" data-status={result.status}>
          <p className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold", meta?.cls)}>
            <Icon aria-hidden="true" className="size-4" />
            {t(`suggest.status.${result.status}`)}
          </p>
          <p className="text-sm">{t(`suggest.statusText.${result.status}`)}</p>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div className="flex gap-2">
              <dt className="text-ink-muted">{t("suggest.remainingLabel")}</dt>
              <dd>{t("tasks.minutes", { n: result.remaining_minutes })}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">{t("suggest.alreadyPlanned")}</dt>
              <dd>{t("tasks.minutes", { n: result.already_planned_minutes })}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-ink-muted">{t("suggest.proposed")}</dt>
              <dd>{t("tasks.minutes", { n: result.proposed_minutes })}</dd>
            </div>
            {result.deadline_at ? (
              <div className="flex gap-2">
                <dt className="text-ink-muted">{t("tasks.due")}</dt>
                <dd>{fmt.dayTime(result.deadline_at)}</dd>
              </div>
            ) : null}
          </dl>

          {result.proposals.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">{t("suggest.proposals")}</legend>
              <ul className="space-y-1">
                {result.proposals.map((p, i) => (
                  <li key={p.start_at}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={picked.has(i)}
                        onChange={(e) =>
                          setPicked((cur) => {
                            const next = new Set(cur);
                            if (e.target.checked) next.add(i);
                            else next.delete(i);
                            return next;
                          })
                        }
                      />
                      <span>
                        {fmt.day(p.start_at)} · {fmt.timeRange(p.start_at, p.end_at)} ({t("tasks.minutes", { n: p.minutes })})
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : null}

          {inf ? (
            <div role="note" className="space-y-2 rounded-md border border-subtle bg-canvas p-3 text-sm" data-testid="infeasibility">
              <p className="flex items-center gap-1.5 font-semibold">
                <CircleAlert aria-hidden="true" className="size-4" />
                {t("suggest.infeasibleTitle")}
              </p>
              <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                <div className="flex gap-2">
                  <dt className="text-ink-muted">{t("suggest.requested")}</dt>
                  <dd>{t("tasks.minutes", { n: inf.requested_minutes })}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-muted">{t("suggest.proposed")}</dt>
                  <dd>{t("tasks.minutes", { n: inf.proposed_minutes })}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-muted">{t("suggest.available")}</dt>
                  <dd>{t("tasks.minutes", { n: inf.available_minutes })}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-muted">{t("suggest.longest")}</dt>
                  <dd>{t("tasks.minutes", { n: inf.longest_block_minutes })}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-ink-muted">{t("suggest.shortfall")}</dt>
                  <dd>{t("tasks.minutes", { n: inf.shortfall_minutes })}</dd>
                </div>
              </dl>
              <ul className="list-disc ps-5">
                {inf.reasons.map((r) => (
                  <li key={r}>{t(`suggest.reason.${r}`, { defaultValue: r })}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-subtle pt-4">
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        {result && result.proposals.length > 0 ? (
          <Button disabled={busy || picked.size === 0} onClick={() => void confirm()}>
            {t("suggest.confirm", { count: picked.size })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
