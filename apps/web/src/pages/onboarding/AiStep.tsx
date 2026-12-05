import { api } from "@time-manger/contracts";
import { Card, CardTitle } from "@time-manger/ui";
import { Cpu, Download, PowerOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAiAvailability } from "../../data/aiStatus";
import { useResource } from "../../data/useResource";
import { formatGb, type AiChoice } from "../../lib/onboarding";
import { StepFrame } from "./StepFrame";
import type { AiStepProps } from "./types";

export function AiStep({ headingRef, onBack, onNext, choice, onChoice }: AiStepProps) {
  const { t } = useTranslation();
  const { availability } = useAiAvailability();
  const options: { value: AiChoice; icon: typeof Cpu; title: string; text: string }[] = [
    { value: "none", icon: PowerOff, title: t("onboarding.ai.none"), text: t("onboarding.ai.noneText") },
    { value: "ollama", icon: Cpu, title: t("onboarding.ai.ollama"), text: t("onboarding.ai.ollamaText") },
  ];
  return (
    <StepFrame title={t("onboarding.ai.title")} lead={t("onboarding.ai.lead")} headingRef={headingRef} onBack={onBack} onNext={onNext}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("onboarding.ai.choice")}</legend>
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-subtle bg-surface p-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
            <input type="radio" name="ai-choice" className="mt-1 size-4 accent-accent" checked={choice === o.value} onChange={() => onChoice(o.value)} />
            <span className="space-y-0.5">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <o.icon aria-hidden="true" className="size-4" />
                {o.title}
              </span>
              <span className="block text-sm">{o.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm" data-testid="ob-ai-current">
        <span className="font-medium">{t("onboarding.ai.current")}: </span>
        {t(`asta.state.${availability}`)}
      </p>
      {choice === "ollama" ? <OllamaGuide /> : null}
    </StepFrame>
  );
}

function OllamaGuide() {
  const { t } = useTranslation();
  const hw = useResource(() => api.system.hardware(), []);
  const d = hw.data;
  const ram = formatGb(d?.ram_gb);
  const rec = d?.recommendation;
  return (
    <div className="space-y-4" data-testid="ob-ollama-guide">
      <Card className="space-y-2">
        <CardTitle>{t("onboarding.ai.hardware")}</CardTitle>
        {hw.error ? <p className="text-sm">{t("onboarding.ai.hardwareFailed")}</p> : null}
        {!d && !hw.error ? <p role="status" className="text-sm">{t("onboarding.ai.hardwareLoading")}</p> : null}
        {d ? (
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="ob-hardware">
            <div className="flex gap-2">
              <dt className="font-medium">{t("onboarding.ai.os")}:</dt>
              <dd dir="ltr">{`${d.os_family} ${d.os_release}`}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium">{t("onboarding.ai.cores")}:</dt>
              <dd>{d.cpu_cores}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="font-medium">{t("onboarding.ai.ram")}:</dt>
              <dd>{ram ? t("onboarding.ai.gb", { n: ram }) : t("onboarding.ai.ramUnknown")}</dd>
            </div>
            {rec ? (
              <div className="flex gap-2">
                <dt className="font-medium">{t("onboarding.ai.tierLabel")}:</dt>
                <dd>{t(`onboarding.ai.tier.${rec.tier}`)}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
        {rec?.notes.includes("gpu_not_probed") ? <p className="text-xs">{t("onboarding.ai.noteGpu")}</p> : null}
        {rec?.notes.includes("larger_models_unbenchmarked") ? <p className="text-xs">{t("onboarding.ai.noteLarge")}</p> : null}
      </Card>

      {rec ? (
        <Card className="space-y-2">
          <CardTitle>{t("onboarding.ai.models")}</CardTitle>
          <ul className="space-y-2 text-sm">
            {rec.models.map((m) => (
              <li key={m.name} className="rounded-md border border-subtle p-2">
                <p className="font-medium">{t(`onboarding.ai.role.${m.role}`)}</p>
                <p dir="ltr" className="text-start">
                  <code>{m.name}</code>
                </p>
                <p>
                  {t("onboarding.ai.size")}: {t("onboarding.ai.gb", { n: m.size_gb })} · {t("onboarding.ai.license")}: {m.license}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-sm">{t("onboarding.ai.total", { n: rec.total_download_gb })}</p>
        </Card>
      ) : null}

      <Card className="space-y-2">
        <CardTitle className="flex items-center gap-2">
          <Download aria-hidden="true" className="size-5" />
          {t("onboarding.ai.guideTitle")}
        </CardTitle>
        <ol className="list-decimal space-y-2 ps-5 text-sm">
          <li>{t("onboarding.ai.guide1")}</li>
          <li>
            {t("onboarding.ai.guide2")}
            {rec ? (
              <pre dir="ltr" className="mt-1 overflow-x-auto rounded-md bg-canvas p-2 text-start text-xs" data-testid="ob-commands">
                {rec.models.map((m) => m.pull_command).join("\n")}
              </pre>
            ) : null}
          </li>
          <li>{t("onboarding.ai.guide3")}</li>
          <li>{t("onboarding.ai.guide4")}</li>
        </ol>
        <p className="text-sm font-medium">{t("onboarding.ai.neverDownloads")}</p>
      </Card>
    </div>
  );
}
