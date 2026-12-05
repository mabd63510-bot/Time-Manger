import { api } from "@time-manger/contracts";
import { Card, CardTitle, cn } from "@time-manger/ui";
import { CircleCheck, Cpu, PowerOff, ServerOff, Volume2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "../../components/common";
import { useAiAvailability } from "../../data/aiStatus";
import { useResource } from "../../data/useResource";
import { aiOffBox, aiUnavailableBox } from "../../lib/tokens-pending";

const ENV = ["TM_AI_PROVIDER", "TM_AI_BASE_URL", "TM_AI_CHAT_MODEL", "TM_AI_EXTRACTION_MODEL", "TM_AI_EMBEDDING_MODEL", "TM_STT_PROVIDER", "TM_STT_MODEL", "TM_WHISPER_BIN", "TM_WHISPER_MODEL_PATH"];

/** Read-only: provider, models and voice state come from the backend's environment configuration. */
export function AiSettings() {
  const { t } = useTranslation();
  const { availability, status } = useAiAvailability();
  const speech = useResource(() => api.ai.speech(), []);
  const stt = speech.data?.stt ?? {};
  const sttOn = stt["available"] === true;
  const sttFacts = Object.entries(stt).filter(([k, v]) => k !== "available" && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"));

  const state = {
    loading: { icon: Cpu, label: t("asta.state.loading"), cls: "border border-subtle bg-surface text-ink" },
    off: { icon: PowerOff, label: t("asta.state.off"), cls: aiOffBox },
    unavailable: { icon: ServerOff, label: t("asta.state.unavailable"), cls: aiUnavailableBox },
    ready: { icon: CircleCheck, label: t("asta.state.ready"), cls: "bg-status-completed-soft text-status-completed" },
    error: { icon: ServerOff, label: t("asta.state.error"), cls: aiUnavailableBox },
  }[availability];
  const Icon = state.icon;

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <CardTitle className="flex items-center gap-2">
          <Cpu aria-hidden="true" className="size-5" />
          {t("aiSettings.title")}
        </CardTitle>
        <p className="text-sm">{t("aiSettings.intro")}</p>
        <p role="status" className={cn("inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold", state.cls)} data-testid="ai-settings-state" data-availability={availability}>
          <Icon aria-hidden="true" className="size-4" />
          {state.label}
        </p>
        {status ? (
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <Row k={t("aiSettings.provider")} v={status.provider} />
            <Row k={t("aiSettings.chatModel")} v={status.configured.chat_model} />
            <Row k={t("aiSettings.extractionModel")} v={status.configured.extraction_model} />
            <Row k={t("aiSettings.embeddingModel")} v={status.configured.embedding_model} />
            <Row k={t("aiSettings.context")} v={String(status.configured.num_ctx)} />
            {status.detail ? <Row k={t("aiSettings.detail")} v={status.detail} auto /> : null}
            <Row k={t("aiSettings.installed")} v={status.installed_models.join(", ") || "—"} />
            <Row k={t("aiSettings.missing")} v={status.missing_models.join(", ") || "—"} />
          </dl>
        ) : null}
        {availability === "off" ? <p className="text-sm">{t("aiSettings.offText")}</p> : null}
      </Card>

      <Card className="space-y-3">
        <CardTitle className="flex items-center gap-2">
          <Volume2 aria-hidden="true" className="size-5" />
          {t("aiSettings.voiceTitle")}
        </CardTitle>
        {speech.error ? <ErrorState error={speech.error} onRetry={speech.reload} /> : null}
        {speech.data ? (
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <Row k={t("aiSettings.stt")} v={sttOn ? t("aiSettings.sttOn") : t("aiSettings.sttOff")} />
            {sttFacts.map(([k, v]) => (
              <Row key={k} k={k} v={String(v)} />
            ))}
            <Row k={t("aiSettings.tts")} v={t("aiSettings.ttsClient")} />
          </dl>
        ) : null}
        <p className="text-sm">{t("aiSettings.voiceNote")}</p>
      </Card>

      <Card className="space-y-2">
        <CardTitle>{t("aiSettings.configTitle")}</CardTitle>
        <p className="text-sm">{t("aiSettings.configText")}</p>
        <p className="text-xs" dir="ltr">
          {ENV.map((e) => (
            <code key={e} className="me-2 inline-block rounded-sm bg-canvas px-1">
              {e}
            </code>
          ))}
        </p>
      </Card>
    </div>
  );
}

function Row({ k, v, auto }: { k: string; v: string; auto?: boolean }) {
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-ink-muted">{k}</dt>
      <dd dir={auto ? "auto" : "ltr"} className="break-words">
        {v}
      </dd>
    </div>
  );
}
