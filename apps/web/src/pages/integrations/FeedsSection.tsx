import { api, type FeedOut, type RefreshOut } from "@time-manger/contracts";
import { Badge, Button, Card, CardTitle, Input, Select } from "@time-manger/ui";
import { CalendarSync, CircleAlert, CircleCheck, Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ConfirmDialog, ErrorState, Field, InlineError } from "../../components/common";
import { useResource } from "../../data/useResource";
import { useFormat } from "../../i18n/useFormat";
import { apiErrorText } from "../../lib/apiError";
import { isFeedUrl } from "./urls";

const INTERVALS = [15, 60, 360, 1440, 10080] as const;
const DEFAULT_INTERVAL = 360;

function errorText(t: ReturnType<typeof useTranslation>["t"], code: string): string {
  const text = t(`apiError.${code}`, { defaultValue: "" });
  return text || t("integrations.feeds.errorUnknown");
}

const STATUS_META = {
  active: { tone: "completed", icon: <CircleCheck className="size-3.5" /> },
  paused: { tone: "pending", icon: <Pause className="size-3.5" /> },
  error: { tone: "missed", icon: <CircleAlert className="size-3.5" /> },
} as const;

export function FeedsSection() {
  const { t } = useTranslation();
  const feeds = useResource(() => api.integrations.feeds.list(), []);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, RefreshOut>>({});
  const [unsubscribing, setUnsubscribing] = useState<FeedOut | null>(null);

  return (
    <section aria-labelledby="int-feeds" className="space-y-3">
      <h2 id="int-feeds" className="text-lg font-semibold">
        {t("integrations.feeds.title")}
      </h2>
      <p className="text-sm">{t("integrations.feeds.text")}</p>
      <div aria-live="polite">
        {notice ? (
          <p className="rounded-md border border-subtle bg-surface p-2 text-sm" data-testid="feed-notice">
            {notice}
          </p>
        ) : null}
      </div>
      {error ? <InlineError>{error}</InlineError> : null}

      <SubscribeCard
        onAdded={(label, refresh) => {
          setNotice(t("integrations.feeds.added", { label }));
          if (refresh) setResults((r) => ({ ...r, [refresh.feed_id]: refresh }));
          feeds.reload();
        }}
      />

      <h3 className="text-base font-semibold">{t("integrations.feeds.listTitle")}</h3>
      {feeds.error ? <ErrorState error={feeds.error} onRetry={feeds.reload} /> : null}
      {!feeds.data && !feeds.error ? (
        <p role="status" className="text-sm">
          {t("integrations.feeds.loading")}
        </p>
      ) : null}
      {feeds.data && feeds.data.items.length === 0 ? <p className="text-sm">{t("integrations.feeds.none")}</p> : null}
      <ul className="space-y-3" aria-label={t("integrations.feeds.listTitle")}>
        {(feeds.data?.items ?? []).map((f) => (
          <li key={f.id}>
            <FeedCard
              feed={f}
              result={results[f.id]}
              onResult={(r) => setResults((x) => ({ ...x, [f.id]: r }))}
              onChanged={feeds.reload}
              onError={setError}
              onUnsubscribe={() => setUnsubscribing(f)}
            />
          </li>
        ))}
      </ul>

      <UnsubscribeDialog
        feed={unsubscribing}
        onClose={() => setUnsubscribing(null)}
        onDone={(msg) => {
          setUnsubscribing(null);
          setNotice(msg);
          setError(null);
          feeds.reload();
        }}
        onError={(m) => {
          setUnsubscribing(null);
          setError(m);
        }}
      />
    </section>
  );
}

function SubscribeCard({ onAdded }: { onAdded: (label: string, refresh: RefreshOut | null) => void }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [interval, setInterval] = useState(DEFAULT_INTERVAL);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isFeedUrl(url)) return setLocal(t("integrations.feeds.errUrl"));
    setLocal(undefined);
    setBusy(true);
    try {
      const out = await api.integrations.feeds.add({ url: url.trim(), label: label.trim() || null, interval_minutes: interval });
      setUrl("");
      setLabel("");
      onAdded(out.label, out.refresh);
    } catch (ex) {
      setError(apiErrorText(t, ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-3">
      <CardTitle className="flex items-center gap-2">
        <CalendarSync aria-hidden="true" className="size-5" />
        {t("integrations.feeds.subscribe")}
      </CardTitle>
      <p className="text-xs text-ink-muted">{t("integrations.feeds.secretNote")}</p>
      <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
        <Field id="feed-url" label={t("integrations.feeds.url")} hint={t("integrations.feeds.urlHint")} error={local}>
          <Input
            id="feed-url"
            type="url"
            dir="ltr"
            autoComplete="off"
            value={url}
            aria-invalid={!!local}
            aria-describedby={local ? "feed-url-hint feed-url-err" : "feed-url-hint"}
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="feed-label" label={t("integrations.feeds.label")}>
            <Input id="feed-label" dir="auto" maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field id="feed-interval" label={t("integrations.feeds.interval")}>
            <Select id="feed-interval" value={interval} onChange={(e) => setInterval(Number(e.target.value))}>
              {INTERVALS.map((n) => (
                <option key={n} value={n}>
                  {t(`integrations.feeds.every.${n}`)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? t("integrations.feeds.subscribing") : t("integrations.feeds.subscribe")}
        </Button>
      </form>
      {error ? <InlineError>{error}</InlineError> : null}
    </Card>
  );
}

function intervalLabel(t: ReturnType<typeof useTranslation>["t"], minutes: number): string {
  return t(`integrations.feeds.every.${minutes}`, { defaultValue: `${minutes} min` }).toLowerCase();
}

function FeedCard({
  feed,
  result,
  onResult,
  onChanged,
  onError,
  onUnsubscribe,
}: {
  feed: FeedOut;
  result: RefreshOut | undefined;
  onResult: (r: RefreshOut) => void;
  onChanged: () => void;
  onError: (m: string | null) => void;
  onUnsubscribe: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormat();
  const [busy, setBusy] = useState<"refresh" | "pause" | null>(null);
  const meta = STATUS_META[feed.status as keyof typeof STATUS_META] ?? STATUS_META.error;
  const code = feed.error_code ?? result?.error_code ?? null;

  async function refresh() {
    onError(null);
    setBusy("refresh");
    try {
      onResult(await api.integrations.feeds.refresh(feed.id, true));
      onChanged();
    } catch (ex) {
      onError(apiErrorText(t, ex));
    } finally {
      setBusy(null);
    }
  }

  async function togglePause() {
    onError(null);
    setBusy("pause");
    try {
      await api.integrations.feeds.update(feed.id, { paused: feed.status !== "paused" });
      onChanged();
    } catch (ex) {
      onError(apiErrorText(t, ex));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-2" data-testid="feed-card" data-status={feed.status}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <CardTitle as="h4" className="break-words">
            {feed.label}
          </CardTitle>
          <p className="text-sm text-ink-muted">
            {t("integrations.feeds.host")}: <span dir="ltr">{feed.host}</span>
          </p>
        </div>
        <Badge tone={meta.tone} icon={meta.icon}>
          {t(`integrations.feeds.status.${feed.status}`, { defaultValue: feed.status })}
        </Badge>
      </div>
      <ul className="space-y-0.5 text-sm">
        <li>{t("integrations.feeds.checksEvery", { interval: intervalLabel(t, feed.interval_minutes) })}</li>
        <li>{feed.last_fetched_at ? t("integrations.feeds.lastChecked", { when: fmt.dayTime(feed.last_fetched_at) }) : t("integrations.feeds.neverChecked")}</li>
        {feed.last_success_at ? <li>{t("integrations.feeds.lastSuccess", { when: fmt.dayTime(feed.last_success_at) })}</li> : null}
        {feed.next_fetch_at && feed.status !== "paused" ? <li>{t("integrations.feeds.nextCheck", { when: fmt.dayTime(feed.next_fetch_at) })}</li> : null}
        <li>{t("integrations.feeds.importedCount", { count: feed.items_imported })}</li>
      </ul>
      {code ? (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-status-missed bg-status-missed-soft p-2 text-sm text-status-missed" data-testid="feed-error">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>{t("integrations.feeds.errorTitle")}:</strong> {errorText(t, code)}
            {feed.consecutive_failures > 1 ? ` (${t("integrations.feeds.failures", { count: feed.consecutive_failures })})` : ""}
          </span>
        </p>
      ) : null}
      {result ? (
        <p className="text-sm" data-testid="feed-result">
          <strong>{t("integrations.feeds.resultTitle")}:</strong>{" "}
          {result.error_code
            ? errorText(t, result.error_code)
            : result.not_modified
              ? t("integrations.feeds.notModified")
              : result.unchanged
                ? t("integrations.feeds.unchanged")
                : t("integrations.feeds.result", { created: result.items_created, duplicates: result.items_duplicate, failed: result.items_failed })}
        </p>
      ) : null}
      <p className="text-xs text-ink-muted">
        {t("integrations.feeds.inboxNote")}{" "}
        <Link to="/inbox" className="font-medium text-accent underline">
          {t("integrations.feeds.openInbox")}
        </Link>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void refresh()}>
          <RefreshCw aria-hidden="true" className="size-4" />
          {busy === "refresh" ? t("integrations.feeds.refreshing") : t("integrations.feeds.refresh")}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void togglePause()}>
          {feed.status === "paused" ? <Play aria-hidden="true" className="size-4" /> : <Pause aria-hidden="true" className="size-4" />}
          {feed.status === "paused" ? t("integrations.feeds.resume") : t("integrations.feeds.pause")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onUnsubscribe}>
          <Trash2 aria-hidden="true" className="size-4" />
          {t("integrations.feeds.unsubscribe")}
        </Button>
      </div>
    </Card>
  );
}

function UnsubscribeDialog({
  feed,
  onClose,
  onDone,
  onError,
}: {
  feed: FeedOut | null;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
}) {
  const { t } = useTranslation();
  const [deleteImported, setDeleteImported] = useState(false);

  async function confirm() {
    if (!feed) return;
    try {
      const out = await api.integrations.feeds.remove(feed.id, deleteImported);
      onDone(
        deleteImported
          ? t("integrations.feeds.unsubscribedDeleted", { label: feed.label, source: out.source_items, inbox: out.inbox_items, kept: out.kept_referenced })
          : t("integrations.feeds.unsubscribed", { label: feed.label }),
      );
    } catch (ex) {
      onError(apiErrorText(t, ex));
    } finally {
      setDeleteImported(false);
    }
  }

  function close() {
    setDeleteImported(false);
    onClose();
  }

  return (
    <ConfirmDialog
      open={feed !== null}
      title={t("integrations.feeds.unsubTitle", { label: feed?.label ?? "" })}
      description={t("integrations.feeds.unsubText")}
      confirmLabel={deleteImported ? t("integrations.feeds.confirmDelete") : t("integrations.feeds.confirmKeep")}
      onCancel={close}
      onConfirm={confirm}
    >
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t("integrations.feeds.choiceLegend")}</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="feed-delete-choice" className="mt-1 accent-accent" checked={!deleteImported} onChange={() => setDeleteImported(false)} />
          <span>
            <strong>{t("integrations.feeds.keep")}</strong>
            <span className="block text-ink-muted">{t("integrations.feeds.keepHelp")}</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="feed-delete-choice" className="mt-1 accent-accent" checked={deleteImported} onChange={() => setDeleteImported(true)} />
          <span>
            <strong>{t("integrations.feeds.deleteImported")}</strong>
            <span className="block text-ink-muted">{t("integrations.feeds.deleteHelp")}</span>
          </span>
        </label>
      </fieldset>
    </ConfirmDialog>
  );
}
