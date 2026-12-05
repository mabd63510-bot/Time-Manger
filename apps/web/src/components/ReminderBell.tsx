import type { DueReminderOut } from "@time-manger/contracts";
import { Button, Dialog, IconButton, Select } from "@time-manger/ui";
import { Bell, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDueReminders } from "../data/reminders";
import { useFormat } from "../i18n/useFormat";
import { apiErrorText } from "../lib/apiError";
import { InlineError } from "./common";
import { ReminderStatus } from "./ReminderStatus";

const SNOOZE_MINUTES = [10, 60, 1440] as const;

function ReminderRow({ r, onError }: { r: DueReminderOut; onError: (m: string | null) => void }) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { dismiss, snooze } = useDueReminders();
  const [minutes, setMinutes] = useState<number>(SNOOZE_MINUTES[0]);
  const run = (p: Promise<void>) => {
    onError(null);
    p.catch((e: unknown) => onError(apiErrorText(t, e)));
  };
  const selectId = `snooze-${r.id}`;
  return (
    <li className="space-y-2 rounded-md border border-subtle bg-canvas p-3 text-sm" data-testid="due-reminder">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold" dir="auto">
          {r.title ?? t("reminders.untitled")}
        </p>
        <ReminderStatus status={r.status} />
      </div>
      <p className="text-ink-muted">
        {t(`reminders.target.${r.target_type}`)} · {t("reminders.dueAt", { when: fmt.dayTime(r.due_at) })}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => run(dismiss(r.id))}>
          {t("reminders.dismiss")}
        </Button>
        <label htmlFor={selectId} className="sr-only">
          {t("reminders.snoozeFor")}
        </label>
        <Select id={selectId} className="h-8 w-auto" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
          {SNOOZE_MINUTES.map((m) => (
            <option key={m} value={m}>
              {t(`reminders.snoozeOption.m${m}`)}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="secondary" onClick={() => run(snooze(r.id, minutes))}>
          {t("reminders.snooze")}
        </Button>
      </div>
    </li>
  );
}

/** Header bell with the number of due reminders, the list dialog and the in-app notification. */
export function ReminderBell() {
  const { t } = useTranslation();
  const { due, fresh, clearFresh } = useDueReminders();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = fresh[0];

  return (
    <>
      <span className="relative inline-flex">
        <IconButton
          variant="secondary"
          aria-label={t("reminders.bell", { count: due.length })}
          aria-haspopup="dialog"
          icon={<Bell className="size-5" />}
          onClick={() => {
            setOpen(true);
            clearFresh();
          }}
        />
        {due.length > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -end-1 -top-1 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-xs font-semibold text-on-accent"
          >
            {due.length}
          </span>
        ) : null}
      </span>

      <div role="status" aria-live="polite" className="contents">
        {first ? (
          <div
            data-testid="reminder-toast"
            className="fixed end-4 top-20 z-40 flex max-w-sm items-start gap-3 rounded-lg border border-strong bg-surface p-3 text-sm text-ink shadow-soft"
          >
            <Bell aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <div className="min-w-0 space-y-2">
              <p className="font-semibold" dir="auto">
                {fresh.length === 1 ? t("reminders.toastOne", { title: first.title ?? t("reminders.untitled") }) : t("reminders.toastMany", { count: fresh.length })}
              </p>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setOpen(true);
                  clearFresh();
                }}
              >
                {t("reminders.view")}
              </Button>
            </div>
            <IconButton aria-label={t("common.close")} icon={<X className="size-4" />} className="size-8" onClick={clearFresh} />
          </div>
        ) : null}
      </div>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("reminders.dueTitle")}
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            {t("common.close")}
          </Button>
        }
      >
        {error ? <InlineError>{error}</InlineError> : null}
        {due.length === 0 ? (
          <p className="text-sm">{t("reminders.noneDue")}</p>
        ) : (
          <ul className="space-y-2" aria-label={t("reminders.dueTitle")}>
            {due.map((r) => (
              <ReminderRow key={r.id} r={r} onError={setError} />
            ))}
          </ul>
        )}
      </Dialog>
    </>
  );
}
