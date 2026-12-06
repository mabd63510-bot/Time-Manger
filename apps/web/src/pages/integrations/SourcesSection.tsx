import type { ConnectorOut } from "@time-manger/contracts";
import { Badge, Button, Card, CardTitle } from "@time-manger/ui";
import { Ban, CircleCheck, KeyRound, Plug } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../../components/common";
import type { Resource } from "../../data/useResource";

const STATUS = {
  ready: { tone: "completed", icon: <CircleCheck className="size-3.5" /> },
  needs_credentials: { tone: "pending", icon: <KeyRound className="size-3.5" /> },
  not_available: { tone: "canceled", icon: <Ban className="size-3.5" /> },
} as const;

type KnownStatus = keyof typeof STATUS;
const isKnown = (s: string): s is KnownStatus => s in STATUS;

export function SourcesSection({ sources }: { sources: Resource<{ items: ConnectorOut[] }> }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="int-sources" className="space-y-3">
      <h2 id="int-sources" className="text-lg font-semibold">
        {t("integrations.sourcesTitle")}
      </h2>
      <p className="text-sm">{t("integrations.sourcesText")}</p>
      {sources.error ? <ErrorState error={sources.error} onRetry={sources.reload} /> : null}
      {!sources.data && !sources.error ? (
        <p role="status" className="text-sm">
          {t("common.loading")}
        </p>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("integrations.sourcesTitle")}>
        {(sources.data?.items ?? []).map((c) => (
          <li key={c.id}>
            <SourceCard c={c} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SourceCard({ c }: { c: ConnectorOut }) {
  const { t } = useTranslation();
  const known = isKnown(c.status);
  const meta = known ? STATUS[c.status as KnownStatus] : STATUS.not_available;
  const needsLogin = c.status === "needs_credentials";
  const noteId = `src-note-${c.id}`;
  let note: ReactNode = null;
  if (needsLogin) note = t("integrations.statusNote.needs_credentials");
  else if (c.status === "not_available") {
    note = t(`integrations.statusNote.${c.id === "audio_wav" ? "audio_off" : c.id === "ocr" ? "ocr" : "not_available"}`);
  }
  return (
    <Card className="flex h-full flex-col gap-2" data-testid="source-card" data-id={c.id} data-status={c.status}>
      <div className="flex items-start justify-between gap-2">
        <CardTitle as="h3" className="flex items-center gap-2">
          <Plug aria-hidden="true" className="size-5 shrink-0" />
          {t(`integrations.src.${c.id}.name`, { defaultValue: c.display_name })}
        </CardTitle>
        <Badge tone={meta.tone} icon={meta.icon} data-testid="source-status">
          {known ? t(`integrations.status.${c.status}`) : c.status}
        </Badge>
      </div>
      {note ? (
        <p id={noteId} className="text-sm font-medium">
          {note}
        </p>
      ) : null}
      <div className="space-y-1">
        <p className="text-xs font-semibold">{t("integrations.permissions")}</p>
        <ul className="list-disc ps-5 text-sm text-ink-muted">
          {c.required_permissions.map((p, i) => (
            <li key={p}>{i === 0 ? t(`integrations.src.${c.id}.perm`, { defaultValue: p }) : p}</li>
          ))}
        </ul>
        {c.scopes.length > 0 ? (
          <p className="text-xs">
            {t("integrations.scopes")}:{" "}
            {c.scopes.map((s) => (
              <code key={s} dir="ltr" className="me-1 inline-block break-all rounded-sm bg-surface px-1">
                {s}
              </code>
            ))}
          </p>
        ) : null}
      </div>
      {c.fallback ? (
        <p className="text-xs text-ink-muted">
          {t("integrations.instead")}: {t(`integrations.src.${c.id}.fallback`, { defaultValue: c.fallback })}
        </p>
      ) : null}
      {c.auth_type !== "none" ? (
        <div className="mt-auto space-y-1 pt-1">
          <Button variant="secondary" size="sm" disabled aria-describedby={noteId}>
            <KeyRound aria-hidden="true" className="size-4" />
            {t("integrations.connect")}
          </Button>
          <p className="text-xs text-ink-muted">{t("integrations.connectOff")}</p>
        </div>
      ) : null}
    </Card>
  );
}
