import { api, type AuditOut } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, Select } from "@time-manger/ui";
import { ScrollText } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, Field } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { useFormat } from "../../i18n/useFormat";
import { wallToInstant } from "../../lib/tz";

const PAGE = 50;
const ACTORS = ["user", "system", "asta", "adapter"];

interface Filters {
  entity: string;
  actor: string;
  action: string;
  since: string;
  until: string;
}
const empty: Filters = { entity: "", actor: "", action: "", since: "", until: "" };

/** Start of the given local day (YYYY-MM-DD) in the preference zone as an ISO instant. */
function dayStartIso(day: string, tz: string, plusDays = 0): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return undefined;
  return wallToInstant(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + plusDays), tz).toISOString();
}

export function AuditSettings() {
  const { t } = useTranslation();
  const fmt = useFormat();
  const { timeZone } = usePrefs();
  const [draft, setDraft] = useState<Filters>(empty);
  const [applied, setApplied] = useState<Filters>(empty);
  const [rows, setRows] = useState<AuditOut[]>([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  async function fetchPage(offset: number): Promise<{ items: AuditOut[]; total: number }> {
    const since = dayStartIso(applied.since, timeZone);
    const until = dayStartIso(applied.until, timeZone, 1);
    return api.audit.list({
      limit: PAGE,
      offset,
      ...(applied.entity ? { entity: applied.entity.trim() } : {}),
      ...(applied.actor ? { actor: applied.actor } : {}),
      ...(applied.action ? { action: applied.action.trim() } : {}),
      ...(since ? { since } : {}),
      ...(until ? { until } : {}),
    });
  }

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag for a fetch that starts with the effect
    setLoading(true);
    fetchPage(0)
      .then((r) => {
        if (!live) return;
        setRows(r.items);
        setTotal(r.total);
        setError(null);
      })
      .catch((e: unknown) => live && setError(e))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchPage closes over `applied` and the zone
  }, [applied, timeZone, tick]);

  async function more() {
    try {
      const r = await fetchPage(rows.length);
      setRows((cur) => [...cur, ...r.items]);
      setTotal(r.total);
    } catch (e) {
      setError(e);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setApplied(draft);
  }

  return (
    <Card className="space-y-4">
      <CardTitle className="flex items-center gap-2">
        <ScrollText aria-hidden="true" className="size-5" />
        {t("audit.title")}
      </CardTitle>
      <p className="text-sm">{t("audit.text")}</p>
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={submit} role="search" aria-label={t("audit.filters")}>
        <Field id="au-entity" label={t("audit.entity")}>
          <Input id="au-entity" dir="ltr" value={draft.entity} onChange={(e) => setDraft({ ...draft, entity: e.target.value })} />
        </Field>
        <Field id="au-actor" label={t("audit.actor")}>
          <Select id="au-actor" value={draft.actor} onChange={(e) => setDraft({ ...draft, actor: e.target.value })}>
            <option value="">{t("common.all")}</option>
            {ACTORS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="au-action" label={t("audit.action")}>
          <Input id="au-action" dir="ltr" value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} />
        </Field>
        <Field id="au-since" label={t("audit.since")}>
          <Input id="au-since" type="date" value={draft.since} onChange={(e) => setDraft({ ...draft, since: e.target.value })} />
        </Field>
        <Field id="au-until" label={t("audit.until")}>
          <Input id="au-until" type="date" value={draft.until} onChange={(e) => setDraft({ ...draft, until: e.target.value })} />
        </Field>
        <div className="flex items-end gap-2">
          <Button type="submit">{t("audit.apply")}</Button>
          <Button
            variant="secondary"
            onClick={() => {
              setDraft(empty);
              setApplied(empty);
            }}
          >
            {t("audit.clear")}
          </Button>
        </div>
      </form>

      {error ? <ErrorState error={error} onRetry={() => setTick((n) => n + 1)} /> : null}
      {loading && rows.length === 0 ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : null}
      {!loading && !error && rows.length === 0 ? <p className="text-sm text-ink-muted">{t("audit.none")}</p> : null}
      {rows.length > 0 ? (
        <>
          <p role="status" className="text-sm text-ink-muted">
            {t("audit.showing", { shown: rows.length, total })}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm" data-testid="audit-table">
              <caption className="sr-only">{t("audit.title")}</caption>
              <thead>
                <tr className="border-b border-subtle">
                  {[t("audit.when"), t("audit.actor"), t("audit.action"), t("audit.entity"), t("audit.details")].map((h) => (
                    <th key={h} scope="col" className="p-2 text-start font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-subtle align-top last:border-0">
                    <td className="p-2 whitespace-nowrap">{fmt.dayTime(r.at)}</td>
                    <td className="p-2">{r.actor}</td>
                    <td className="p-2" dir="ltr">
                      <code>{r.action}</code>
                    </td>
                    <td className="p-2" dir="ltr">
                      <code>{r.entity}</code> <span className="text-ink-muted">{r.entity_id.slice(0, 8)}</span>
                    </td>
                    <td className="p-2">
                      {r.before || r.after || r.tool_call_id ? (
                        <details>
                          <summary className="cursor-pointer">{t("audit.show")}</summary>
                          <pre dir="ltr" className="mt-1 max-h-48 max-w-md overflow-auto rounded-sm bg-canvas p-2 text-xs whitespace-pre-wrap break-words">
                            {JSON.stringify({ before: r.before, after: r.after, tool_call_id: r.tool_call_id }, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length < total ? (
            <Button variant="secondary" onClick={() => void more()}>
              {t("audit.more")}
            </Button>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}
