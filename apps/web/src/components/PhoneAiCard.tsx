import { Button, Card, CardTitle, Label, Textarea, cn } from "@time-manger/ui";
import { CircleCheck, Download, LoaderCircle, Smartphone, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { InlineError } from "./common";
import { aiProbe, astaSystemPrompt, gigabytes, localAi, type LocalAiAnswer, type LocalAiStatus, type ModelDownload, type PhoneCapabilities } from "../lib/localAi";

/**
 * Test card for ASTA running on the phone itself (Gemma 4 E2B, LiteRT-LM). Shown only inside the
 * Android app. ASTA's real chat still uses the computer's AI; this card proves the model runs here and
 * measures its speed (docs/phone/asta-on-phone-study.md).
 */
export function PhoneAiCard() {
  const plugin = localAi();
  if (!plugin) return null;
  return <PhoneAiCardInner />;
}

function PhoneAiCardInner() {
  const { t, i18n } = useTranslation();
  const plugin = localAi()!;
  const [status, setStatus] = useState<LocalAiStatus | null>(null);
  const [caps, setCaps] = useState<PhoneCapabilities | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "asking">("idle");
  const [loadInfo, setLoadInfo] = useState<{ backend: string; loadSeconds: number } | null>(null);
  const [prompt, setPrompt] = useState(() => t("phoneAi.samplePrompt"));
  const [answer, setAnswer] = useState("");
  const [stats, setStats] = useState<LocalAiAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dl, setDl] = useState<ModelDownload | null>(null);
  const live = useRef("");
  const downloading = dl?.state === "running" || dl?.state === "paused" || dl?.state === "verifying";

  // While the model downloads, ask Android how far it got every 2 seconds.
  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(() => {
      void plugin.downloadStatus().then(async (d) => {
        setDl(d);
        if (d.state === "done") setStatus(await plugin.status());
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [downloading, plugin]);

  useEffect(() => {
    let gone = false;
    void plugin.status().then((s) => {
      if (gone) return;
      setStatus(s);
      if (s.loaded) setPhase("ready");
    });
    void plugin.downloadStatus().then((d) => !gone && setDl(d)).catch(() => undefined);
    void aiProbe()
      ?.getCapabilities()
      .then((c) => !gone && setCaps(c))
      .catch(() => undefined);
    const sub = plugin.addListener("partial", (e) => {
      live.current += e.text;
      setAnswer(live.current);
    });
    return () => {
      gone = true;
      void sub.then((l) => l.remove());
    };
  }, [plugin]);

  async function start() {
    setError(null);
    setPhase("loading");
    try {
      const r = await plugin.load({ backend: "auto" });
      setLoadInfo(r);
      setPhase("ready");
      setStatus(await plugin.status());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("idle");
    }
  }

  async function download() {
    setError(null);
    try {
      const r = await plugin.download();
      setDl({ state: r.state });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function ask() {
    setError(null);
    setStats(null);
    live.current = "";
    setAnswer("");
    setPhase("asking");
    try {
      const r = await plugin.generate({ prompt, system: astaSystemPrompt(i18n.language, new Date()), maxTokens: 400 });
      setAnswer(r.text);
      setStats(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPhase("ready");
    }
  }

  const present = status?.modelPresent === true;
  return (
    <Card className="space-y-3" data-testid="phone-ai">
      <CardTitle className="flex items-center gap-2">
        <Smartphone aria-hidden="true" className="size-5" />
        {t("phoneAi.title")}
      </CardTitle>
      <p className="text-sm">{t("phoneAi.intro")}</p>

      {caps ? (
        <p className="text-sm" data-testid="phone-ai-caps">
          {t("phoneAi.caps", { device: caps.device, ram: (caps.totalRamMb / 1024).toFixed(1), free: (caps.freeStorageMb / 1024).toFixed(1) })}{" "}
          {caps.onDeviceModel === "gemma-4-e2b" ? t("phoneAi.fits") : t("phoneAi.tight")}
        </p>
      ) : null}

      {status && !present ? (
        <div className="space-y-3 rounded-md border border-subtle bg-canvas p-3 text-sm" data-testid="phone-ai-missing">
          <p className="font-semibold">{t("phoneAi.missing")}</p>
          {downloading ? (
            <div className="space-y-2" data-testid="phone-ai-download">
              <label htmlFor="phone-ai-progress" className="block">
                {dl?.state === "verifying"
                  ? t("phoneAi.verifying")
                  : dl?.state === "paused"
                    ? t("phoneAi.paused")
                    : t("phoneAi.downloading", { done: gigabytes(dl?.bytes ?? 0), total: gigabytes(dl?.total && dl.total > 0 ? dl.total : status.modelBytes || 2_588_147_712) })}
              </label>
              <progress id="phone-ai-progress" className="h-2 w-full accent-accent" max={dl?.total && dl.total > 0 ? dl.total : 2_588_147_712} value={dl?.state === "verifying" ? undefined : (dl?.bytes ?? 0)} />
              {dl?.state !== "verifying" ? (
                <Button variant="secondary" onClick={() => void plugin.cancelDownload().then(() => setDl({ state: "none" }))}>
                  {t("phoneAi.cancelDownload")}
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <p>{t("phoneAi.downloadText")}</p>
              {dl?.state === "failed" ? <InlineError>{dl.reason ?? t("phoneAi.downloadFailed")}</InlineError> : null}
              <Button onClick={() => void download()} data-testid="phone-ai-download-start">
                <Download aria-hidden="true" className="size-4" />
                {t("phoneAi.download")}
              </Button>
            </>
          )}
          <details className="text-xs">
            <summary className="cursor-pointer">{t("phoneAi.copyTitle")}</summary>
            <p className="mt-1">{t("phoneAi.copyTo")}</p>
            <code dir="ltr" className="block break-all">
              {status.modelPath}
            </code>
          </details>
        </div>
      ) : null}

      {present && phase === "idle" ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void start()} data-testid="phone-ai-start">
            {t("phoneAi.start")}
          </Button>
          <span className="text-sm">{t("phoneAi.size", { size: gigabytes(status!.modelBytes) })}</span>
        </div>
      ) : null}

      {phase === "loading" ? (
        <p role="status" className="flex items-center gap-2 text-sm">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          {t("phoneAi.loading")}
        </p>
      ) : null}

      {phase === "ready" || phase === "asking" ? (
        <div className="space-y-3">
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-status-completed" data-testid="phone-ai-ready">
            <CircleCheck aria-hidden="true" className="size-4" />
            {loadInfo
              ? t("phoneAi.readyIn", { backend: loadInfo.backend.toUpperCase(), seconds: loadInfo.loadSeconds.toFixed(0) })
              : t("phoneAi.ready", { backend: (status?.backend ?? "").toUpperCase() })}
          </p>
          <div className="space-y-1">
            <Label htmlFor="phone-ai-prompt">{t("phoneAi.question")}</Label>
            <Textarea id="phone-ai-prompt" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={phase === "asking"} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void ask()} disabled={phase === "asking" || !prompt.trim()} data-testid="phone-ai-ask">
              {phase === "asking" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
              {phase === "asking" ? t("phoneAi.writing") : t("phoneAi.ask")}
            </Button>
            {phase === "asking" ? (
              <Button variant="secondary" onClick={() => void plugin.cancel()}>
                <Square aria-hidden="true" className="size-4" />
                {t("phoneAi.stop")}
              </Button>
            ) : null}
          </div>
          {answer ? (
            <div aria-live="polite" className={cn("whitespace-pre-wrap rounded-md border border-subtle bg-canvas p-3 text-sm")} dir="auto" data-testid="phone-ai-answer">
              {answer}
            </div>
          ) : null}
          {stats ? (
            <p className="text-xs" data-testid="phone-ai-stats">
              {t("phoneAi.stats", {
                first: (stats.firstTokenSeconds ?? stats.seconds).toFixed(1),
                total: stats.seconds.toFixed(1),
                speed: stats.decodeTokensPerSecond ? stats.decodeTokensPerSecond.toFixed(1) : "—",
              })}
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? <InlineError>{error}</InlineError> : null}
    </Card>
  );
}
