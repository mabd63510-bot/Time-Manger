import { Badge, Button, Card, CardTitle, PageHeader } from "@time-manger/ui";
import { Plug, Unplug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { DemoBadge } from "../components/common";
import { integrationSources } from "../demo/data";

export function IntegrationsPage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <PageHeader description={t("integrations.intro")} actions={<DemoBadge />} />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {integrationSources.map((id) => (
          <li key={id}>
            <Card className="flex h-full flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <CardTitle as="h2" className="flex items-center gap-2">
                  <Plug aria-hidden="true" className="size-5 shrink-0" />
                  {t(`integrations.items.${id}.name`)}
                </CardTitle>
                <Badge icon={<Unplug className="size-3.5" />}>{t("common.notConnected")}</Badge>
              </div>
              <p className="flex-1 text-sm text-ink-muted">{t(`integrations.items.${id}.desc`)}</p>
              <div>
                <Button variant="secondary" size="sm" disabled aria-describedby={`int-hint-${id}`}>
                  {t("integrations.connect")}
                </Button>
                <p id={`int-hint-${id}`} className="mt-1 text-xs text-ink-muted">
                  {t("common.comingPhase12")}
                </p>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
