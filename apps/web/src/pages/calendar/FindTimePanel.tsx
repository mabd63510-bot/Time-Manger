import { api, type FindOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Select } from "@time-manger/ui";
import { Search } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, InlineError } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { errorMessage } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";

/** "Find free time": asks /availability/find for slots, or shows the impossible report. */
export function FindTimePanel({
  slot,
  onUse,
}: {
  slot: 15 | 30 | 60;
  onUse: (slot: { start: string; end: string }) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const [minutes, setMinutes] = useState("60");
  const [days, setDays] = useState("7");
  const [result, setResult] = useState<FindOut | null>(null);
  const [duration, setDuration] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function find() {
    const n = Number(minutes);
    setResult(null);
    if (!Number.isInteger(n) || n < 5 || n > 1440) return setError(t("calendar.find.errDuration"));
    setError(null);
    setBusy(true);
    try {
      const start = new Date();
      const end = new Date(start.getTime() + Number(days) * 86400000);
      const r = await api.findFreeTime({
        duration_minutes: n,
        start: start.toISOString(),
        end: end.toISOString(),
        slot_minutes: slot,
        limit: 10,
      });
      setDuration(n);
      setResult(r);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const report = result?.status === "impossible" ? result.impossible : null;
  return (
    <Card className="space-y-3" aria-labelledby="find-h">
      <CardTitle id="find-h">{t("calendar.find.title")}</CardTitle>
      <p className="text-sm">{t("calendar.find.intro", { slot })}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void find();
        }}
      >
        <Field id="find-minutes" label={t("calendar.find.duration")} className="w-40">
          <Input id="find-minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field id="find-days" label={t("calendar.find.window")} className="w-48">
          <Select id="find-days" value={days} onChange={(e) => setDays(e.target.value)}>
            {["3", "7", "14", "30"].map((d) => (
              <option key={d} value={d}>
                {t("calendar.find.days", { n: d })}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={busy}>
          <Search aria-hidden="true" className="size-4" />
          {t("calendar.find.go")}
        </Button>
      </form>
      {error ? <InlineError>{error}</InlineError> : null}
      <div aria-live="polite">
        {result?.status === "ok" ? (
          result.candidates.length === 0 ? (
            <p className="text-sm">{t("calendar.find.none")}</p>
          ) : (
            <ul className="space-y-2" aria-label={t("calendar.find.title")}>
              {result.candidates.map((c) => (
                <li key={c.start_at} data-testid="free-slot" className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {fmt.day(c.start_at)} · {fmt.timeRange(c.start_at, c.end_at)}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      onUse({
                        start: c.start_at,
                        end: new Date(Date.parse(c.start_at) + duration * 60000).toISOString(),
                      })
                    }
                  >
                    {t("calendar.find.use")}
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {report ? (
          <div data-testid="impossible-report" className="space-y-2 rounded-md border border-subtle bg-canvas p-3 text-sm">
            <p className="font-semibold">{t("calendar.find.impossible")}</p>
            <ul className="list-disc ps-5">
              <li>{t("calendar.find.requested", { n: report.requested_minutes })}</li>
              <li>{t("calendar.find.available", { n: report.available_minutes })}</li>
              <li>{t("calendar.find.longest", { n: report.longest_block_minutes })}</li>
              <li>{t("calendar.find.shortfall", { n: report.shortfall_minutes })}</li>
            </ul>
            {report.reasons.length > 0 ? (
              <ul className="list-disc ps-5 text-ink-muted">
                {report.reasons.map((r) => (
                  <li key={r} dir="auto">
                    {r}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="text-xs text-ink-muted">{t("calendar.find.tz", { tz: timeZone })}</p>
    </Card>
  );
}
