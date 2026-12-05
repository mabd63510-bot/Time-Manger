import { SegmentedControl } from "@time-manger/ui";
import { Palette } from "lucide-react";
import { useTranslation } from "react-i18next";
import { usePrefs } from "../../data/prefs";
import { isLocale, locales, setLocale, type Locale } from "../../i18n";
import { saveTheme, type Theme } from "../../lib/onboarding";
import { StepFrame } from "./StepFrame";
import type { StepProps } from "./types";

export function LanguageStep({ headingRef, onBack, onNext }: StepProps) {
  const { t, i18n } = useTranslation();
  const { update } = usePrefs();
  const current: Locale = isLocale(i18n.language) ? i18n.language : "en";
  const theme: Theme = "light"; // the only approved theme (docs/DESIGN_SYSTEM.md: dark is not defined yet)
  return (
    <StepFrame
      title={t("onboarding.language.title")}
      lead={t("onboarding.language.lead")}
      headingRef={headingRef}
      onBack={onBack}
      onNext={() => {
        saveTheme(theme);
        onNext();
      }}
    >
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("onboarding.language.label")}</p>
        <SegmentedControl<Locale>
          aria-label={t("onboarding.language.label")}
          value={current}
          onChange={(l) => {
            setLocale(l);
            void update({ locale: l }).catch(() => undefined);
          }}
          options={locales.map((l) => ({ value: l, label: t(`languages.name.${l}`), lang: l }))}
        />
      </div>
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Palette aria-hidden="true" className="size-4" />
          {t("onboarding.language.theme")}
        </p>
        <p className="text-sm">{t("onboarding.language.themeLead")}</p>
        <SegmentedControl<"light" | "dark">
          aria-label={t("onboarding.language.theme")}
          value={theme}
          onChange={() => undefined}
          options={[
            { value: "light", label: t("onboarding.language.themeLight") },
            { value: "dark", label: t("onboarding.language.themeDark"), disabled: true },
          ]}
        />
      </div>
    </StepFrame>
  );
}
