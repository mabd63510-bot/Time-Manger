import { api } from "@time-manger/contracts";
import { Badge, Card, CardTitle, PageHeader } from "@time-manger/ui";
import { CircleCheck, Clock, FileInput, Plug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { ErrorState } from "../components/common";
import { useResource } from "../data/useResource";
import { formatBytes } from "../lib/format";

/** Connectors that need accounts or network access. None of them exists yet; every one is listed as planned. */
const PLANNED = ["google_calendar", "outlook", "moodle", "ical", "gmail", "notion", "telegram", "whatsapp", "google_drive", "onedrive", "folders", "web"] as const;

export function IntegrationsPage() {
  const { t, i18n } = useTranslation();
  const adapters = useResource(() => api.imports.adapters(), []);
  return (
    <div className="space-y-4">
      <PageHeader description={t("integrations.intro")} />

      <section aria-labelledby="int-working" className="space-y-3">
        <h2 id="int-working" className="text-lg font-semibold">
          {t("integrations.workingTitle")}
        </h2>
        <p className="text-sm">
          {t("integrations.workingText")}{" "}
          <Link to="/documents" className="font-medium text-accent underline">
            {t("integrations.openDocuments")}
          </Link>
        </p>
        {adapters.error ? <ErrorState error={adapters.error} onRetry={adapters.reload} /> : null}
        {!adapters.data && !adapters.error ? (
          <p role="status" className="text-sm">
            {t("common.loading")}
          </p>
        ) : null}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("integrations.workingTitle")}>
          {(adapters.data?.adapters ?? []).map((a) => (
            <li key={a.kind}>
              <Card className="flex h-full flex-col gap-2" data-testid="adapter-card" data-kind={a.kind}>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle as="h3" className="flex items-center gap-2">
                    <FileInput aria-hidden="true" className="size-5 shrink-0" />
                    {a.display_name}
                  </CardTitle>
                  <Badge tone="completed" icon={<CircleCheck className="size-3.5" />}>
                    {t("integrations.working")}
                  </Badge>
                </div>
                <p className="text-sm text-ink-muted">{t(`imports.adapterDesc.${a.kind}`, { defaultValue: "" })}</p>
                {a.extensions.length > 0 ? (
                  <p className="text-xs">
                    {t("integrations.extensions")}: <span dir="ltr">{a.extensions.join(" ")}</span>
                  </p>
                ) : null}
                <p className="text-xs">
                  {t("integrations.capabilities")}: {a.capabilities.map((c) => t(`integrations.capability.${c}`, { defaultValue: c })).join(", ") || "—"}
                </p>
              </Card>
            </li>
          ))}
        </ul>
        {adapters.data ? <p className="text-xs text-ink">{t("documents.maxSize", { size: formatBytes(adapters.data.max_upload_bytes, i18n.language) })}</p> : null}
      </section>

      <section aria-labelledby="int-planned" className="space-y-3">
        <h2 id="int-planned" className="text-lg font-semibold">
          {t("integrations.plannedTitle")}
        </h2>
        <p className="text-sm">{t("integrations.plannedText")}</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label={t("integrations.plannedTitle")}>
          {PLANNED.map((id) => (
            <li key={id}>
              <Card className="flex h-full flex-col gap-2" data-testid="planned-card">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle as="h3" className="flex items-center gap-2">
                    <Plug aria-hidden="true" className="size-5 shrink-0" />
                    {t(`integrations.items.${id}.name`)}
                  </CardTitle>
                  <Badge tone="pending" icon={<Clock className="size-3.5" />}>
                    {t("integrations.planned")}
                  </Badge>
                </div>
                <p className="text-sm text-ink-muted">{t(`integrations.items.${id}.desc`)}</p>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
