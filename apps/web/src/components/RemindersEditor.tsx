import { api, type ReminderOut, type ReminderTarget } from "@time-manger/contracts";
import { Button, Input, Select } from "@time-manger/ui";
import { BellPlus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useDueReminders } from "../data/reminders";
import { useResource } from "../data/useResource";
import { usePrefs } from "../data/prefs";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { localInputToIso } from "../lib/tz";
import { ErrorState, InlineError } from "./common";
import { ReminderStatus } from "./ReminderStatus";

/** Minutes before the start or deadline, plus a specific time. */
const OFFSETS = [0, 5, 10, 15, 30, 60, 120, 1440] as const;
const ABSOLUTE = "at";

/** List, add, dismiss, snooze and delete the reminders of one task, event, work session or deadline. */
export function RemindersEditor({ targetType, targetId, anchorLabel }: { targetType: ReminderTarget; targetId: string; anchorLabel?: string }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const { refresh } = useDueReminders();
  const list = useResource(() => api.reminders.list({ target_type: targetType, target_id: targetId }), [targetType, targetId]);
  const [offset, setOffset] = useState<string>("10");
  const [at, setAt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idBase = `rem-${targetType}-${targetId}`;

  async function act(fn: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
      list.reload();
      refresh();
    } catch (e) {
      setError(apiErrorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  function add(e: FormEvent) {
    e.preventDefault();
    if (offset === ABSOLUTE) {
      const iso = localInputToIso(at, timeZone);
      if (!iso) return setError(t("reminders.errAt"));
      void act(() => api.reminders.create({ target_type: targetType, target_id: targetId, remind_at: iso }));
    } else {
      void act(() => api.reminders.create({ target_type: targetType, target_id: targetId, offset_minutes: Number(offset) }));
    }
  }

  const rows = list.data?.items ?? [];
  const describe = (r: ReminderOut): string =>
    r.offset_minutes !== null
      ? r.offset_minutes === 0
        ? t("reminders.atAnchor", { anchor: anchorLabel ?? t(`reminders.anchor.${targetType}`) })
        : t("reminders.beforeAnchor", { minutes: r.offset_minutes, anchor: anchorLabel ?? t(`reminders.anchor.${targetType}`) })
      : r.remind_at
        ? t("reminders.atTime", { when: fmt.dayTime(r.remind_at) })
        : "";

  return (
    <section aria-label={t("reminders.title")} className="space-y-2" data-testid="reminders-editor">
      <h3 className="text-sm font-semibold">{t("reminders.title")}</h3>
      {list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : null}
      {list.data && rows.length === 0 ? <p className="text-sm text-ink-muted">{t("reminders.none")}</p> : null}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="reminder-row">
            <span>{describe(r)}</span>
            <ReminderStatus status={r.status} />
            {r.trigger_at ? <span className="text-ink-muted">{fmt.dayTime(r.trigger_at)}</span> : null}
            <span className="ms-auto flex gap-1">
              {r.status !== "dismissed" ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => api.reminders.dismiss(r.id))}>
                  {t("reminders.dismiss")}
                </Button>
              ) : null}
              {r.status !== "snoozed" ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => api.reminders.snooze(r.id, { minutes: 60 }))}>
                  {t("reminders.snoozeHour")}
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" disabled={busy} aria-label={`${t("common.delete")}: ${describe(r)}`} onClick={() => void act(() => api.reminders.remove(r.id))}>
                <Trash2 aria-hidden="true" className="size-4" />
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
        <div className="space-y-1">
          <label htmlFor={`${idBase}-offset`} className="text-xs font-medium">
            {t("reminders.when")}
          </label>
          <Select id={`${idBase}-offset`} className="w-auto" value={offset} onChange={(e) => setOffset(e.target.value)}>
            {OFFSETS.map((m) => (
              <option key={m} value={m}>
                {m === 0 ? t("reminders.offset.zero") : t("reminders.offset.before", { minutes: m })}
              </option>
            ))}
            <option value={ABSOLUTE}>{t("reminders.offset.absolute")}</option>
          </Select>
        </div>
        {offset === ABSOLUTE ? (
          <div className="space-y-1">
            <label htmlFor={`${idBase}-at`} className="text-xs font-medium">
              {t("reminders.atLabel", { tz: timeZone })}
            </label>
            <Input id={`${idBase}-at`} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
          </div>
        ) : null}
        <Button type="submit" size="md" variant="secondary" disabled={busy}>
          <BellPlus aria-hidden="true" className="size-4" />
          {t("reminders.add")}
        </Button>
      </form>
      {error ? <InlineError>{error}</InlineError> : null}
    </section>
  );
}
