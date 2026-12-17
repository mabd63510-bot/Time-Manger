import { SegmentedControl, Button, cn } from "@time-manger/ui";
import { Check, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { isLocale, locales, setLocale, type Locale } from "../i18n";
import {
  STEPS,
  loadState,
  restartState,
  saveState,
  stepAfter,
  type AiChoice,
  type StepId,
  type OnboardingState,
} from "../lib/onboarding";
import { astaShown, isAndroidApp } from "../lib/phoneApp";
import { AiStep } from "./onboarding/AiStep";
import { LanguageStep } from "./onboarding/LanguageStep";
import { PermissionsStep } from "./onboarding/PermissionsStep";
import { ProfileStep } from "./onboarding/ProfileStep";
import { StepFrame } from "./onboarding/StepFrame";

// Steps hidden in the Android app (lib/phoneApp): the AI step is part of ASTA, which is on hold there; the permissions
// step asks the browser for notifications and the microphone, which the Android WebView does not offer (it showed
// "Not supported in this browser" and "Block"; docs/phone/pre-install-qa.md).
const HIDDEN_STEPS: readonly StepId[] = [...(astaShown() ? [] : (["ai"] as const)), ...(isAndroidApp() ? (["permissions"] as const) : [])];
const VISIBLE_STEPS = STEPS.filter((s) => !HIDDEN_STEPS.includes(s));

function initialState(): OnboardingState {
  const saved = loadState();
  // An unfinished run resumes where it stopped; a finished or skipped one starts again.
  const s = saved && saved.status === "in_progress" ? saved : restartState(saved);
  return HIDDEN_STEPS.includes(STEPS[s.step]!) ? { ...s, step: stepAfter(s.step, 1, HIDDEN_STEPS) } : s;
}

export function OnboardingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [state, setState] = useState<OnboardingState>(initialState);
  // Focus moves to the new step heading once it exists (some steps render after their data loads).
  const pendingFocus = useRef(false);
  const heading = useCallback((el: HTMLHeadingElement | null) => {
    if (el && pendingFocus.current) {
      pendingFocus.current = false;
      el.focus();
    }
  }, []);
  const current: Locale = isLocale(i18n.language) ? i18n.language : "en";
  const stepId = STEPS[state.step]!;
  const shown = Math.max(VISIBLE_STEPS.indexOf(stepId), 0);

  useEffect(() => {
    saveState(state);
  }, [state]);

  const go = (dir: 1 | -1) => {
    pendingFocus.current = true;
    setState((s) => ({ ...s, step: stepAfter(s.step, dir, HIDDEN_STEPS) }));
  };
  const leave = (status: "skipped" | "completed") => {
    saveState({ ...state, status });
    void navigate("/");
  };
  const common = { headingRef: heading, onNext: () => go(1), onBack: state.step > 0 ? () => go(-1) : undefined };
  const setAi = (ai: AiChoice) => setState((s) => ({ ...s, ai }));

  return (
    <div className="tm-glass min-h-screen bg-canvas text-ink">
      <a href="#onboarding-main" className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-on-accent">
        {t("app.skip")}
      </a>
      <header className="tm-glass-bar flex flex-wrap items-center justify-between gap-3 border-b border-subtle bg-surface px-4 py-3 md:px-8">
        <p className="text-lg font-semibold">{t("app.name")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl<Locale>
            aria-label={t("common.language")}
            value={current}
            onChange={setLocale}
            options={locales.map((l) => ({ value: l, label: t(`languages.short.${l}`), ariaLabel: t(`languages.name.${l}`), lang: l }))}
          />
          <Button variant="ghost" onClick={() => leave("skipped")}>
            {t("onboarding.skip")}
          </Button>
        </div>
      </header>

      <div className="tm-glass-scope mx-auto w-full max-w-3xl space-y-6 px-4 py-6 md:px-8">
        <nav aria-label={t("onboarding.steps")}>
          <p className="text-sm font-medium">{t("onboarding.stepOf", { n: shown + 1, total: VISIBLE_STEPS.length })}</p>
          <ol className="mt-2 flex flex-wrap gap-2">
            {VISIBLE_STEPS.map((id, i) => {
              const done = i < shown;
              const active = i === shown;
              return (
                <li
                  key={id}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs",
                    active ? "border-accent bg-accent-soft font-semibold" : "border-subtle bg-surface",
                  )}
                >
                  {done ? <Check aria-hidden="true" className="size-3.5 text-status-completed" /> : <span aria-hidden="true">{i + 1}</span>}
                  <span className={active ? "" : "sr-only sm:not-sr-only"}>{t(`onboarding.stepName.${id}`)}</span>
                </li>
              );
            })}
          </ol>
        </nav>

        <main id="onboarding-main" tabIndex={-1} className="rounded-lg border border-subtle bg-surface p-5 outline-none">
          {stepId === "welcome" ? <Welcome {...common} /> : null}
          {stepId === "profile" ? <ProfileStep {...common} /> : null}
          {stepId === "language" ? <LanguageStep {...common} /> : null}
          {stepId === "ai" && !HIDDEN_STEPS.includes("ai") ? <AiStep {...common} choice={state.ai} onChoice={setAi} /> : null}
          {stepId === "permissions" ? <PermissionsStep {...common} /> : null}
          {stepId === "finish" ? <Finish {...common} ai={HIDDEN_STEPS.includes("ai") ? null : state.ai} lang={current} onDone={() => leave("completed")} /> : null}
        </main>
        <p className="text-xs">{t("onboarding.skipHint")}</p>
      </div>
    </div>
  );
}

function Welcome({ headingRef, onNext }: { headingRef: React.Ref<HTMLHeadingElement>; onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <StepFrame title={t("onboarding.welcome.title")} lead={t("onboarding.welcome.lead")} headingRef={headingRef} onNext={onNext} nextLabel={t("onboarding.welcome.start")}>
      <ul className="space-y-2 text-sm">
        {(["p1", "p2", "p3"] as const).map((k) => (
          <li key={k} className="flex items-start gap-2">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-completed" />
            {t(`onboarding.welcome.${k}`)}
          </li>
        ))}
      </ul>
    </StepFrame>
  );
}

function Finish({ headingRef, onBack, ai, lang, onDone }: { headingRef: React.Ref<HTMLHeadingElement>; onBack?: (() => void) | undefined; ai: AiChoice | null; lang: Locale; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <StepFrame title={t("onboarding.finish.title")} lead={t("onboarding.finish.lead")} headingRef={headingRef} onBack={onBack} onNext={onDone} nextLabel={t("onboarding.finish.done")}>
      <dl className="space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="font-medium">{t("onboarding.finish.language")}:</dt>
          <dd lang={lang}>{t(`languages.name.${lang}`)}</dd>
        </div>
        {ai ? (
          <div className="flex gap-2">
            <dt className="font-medium">{t("onboarding.finish.ai")}:</dt>
            <dd>{ai === "ollama" ? t("onboarding.finish.aiOllama") : t("onboarding.finish.aiNone")}</dd>
          </div>
        ) : null}
      </dl>
    </StepFrame>
  );
}
