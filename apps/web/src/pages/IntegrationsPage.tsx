import { api } from "@time-manger/contracts";
import { PageHeader } from "@time-manger/ui";
import { useResource } from "../data/useResource";
import { useTranslation } from "react-i18next";
import { FeedsSection } from "./integrations/FeedsSection";
import { FilesCard } from "./integrations/FilesCard";
import { SourcesSection } from "./integrations/SourcesSection";
import { UrlImportCard } from "./integrations/UrlImportCard";

export function IntegrationsPage() {
  const { t } = useTranslation();
  const sources = useResource(() => api.integrations.list(), []);
  const audio = sources.data?.items.find((c) => c.id === "audio_wav");
  return (
    <div className="space-y-6">
      <PageHeader description={t("integrations.intro")} />
      <SourcesSection sources={sources} />
      <FeedsSection />
      <section aria-labelledby="int-import" className="space-y-3">
        <h2 id="int-import" className="text-lg font-semibold">
          {t("integrations.workingTitle")}
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <UrlImportCard />
          <FilesCard audioReady={audio ? audio.status === "ready" : null} />
        </div>
      </section>
    </div>
  );
}
