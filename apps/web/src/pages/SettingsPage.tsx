import { Badge, Card, CardTitle, Label, PageHeader, SegmentedControl } from "@time-manger/ui";
import { Cpu, Palette, ShieldCheck, WifiOff } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isLocale, locales, setLocale, type Locale } from "../i18n";

const selectCls =
  "h-10 w-full max-w-xs rounded-md border border-strong bg-surface px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const current: Locale = isLocale(i18n.language) ? i18n.language : "en";
  const [block, setBlock] = useState("30");
  return (
    <div className="space-y-4">
      <PageHeader description={t("settings.intro")} />

      <Card className="space-y-3">
        <CardTitle>{t("settings.language")}</CardTitle>
        <p className="text-sm">{t("settings.languageText")}</p>
        <SegmentedControl<Locale>
          aria-label={t("common.language")}
          value={current}
          onChange={setLocale}
          options={locales.map((l) => ({ value: l, label: t(`languages.name.${l}`), lang: l }))}
        />
      </Card>

      <Card className="space-y-2">
        <CardTitle className="flex items-center gap-2">
          <Palette aria-hidden="true" className="size-5" />
          {t("settings.theme")}
        </CardTitle>
        <p className="text-sm">{t("settings.themeText")}</p>
      </Card>

      <Card className="space-y-2">
        <CardTitle className="flex items-center gap-2">
          <Cpu aria-hidden="true" className="size-5" />
          {t("settings.ai")}
        </CardTitle>
        <p className="flex items-center gap-2 text-sm">
          <Badge icon={<WifiOff className="size-3.5" />}>{t("common.notConnected")}</Badge>
          {t("settings.aiText")}
        </p>
      </Card>

      <Card className="space-y-2">
        <CardTitle>{t("settings.block")}</CardTitle>
        <Label htmlFor="block-default">{t("settings.blockLabel")}</Label>
        <select id="block-default" className={selectCls} value={block} onChange={(e) => setBlock(e.target.value)}>
          {["15", "30", "60"].map((m) => (
            <option key={m} value={m}>
              {t("calendar.minutes", { n: m })}
            </option>
          ))}
        </select>
        <p className="text-xs text-ink-muted">{t("settings.blockHint")}</p>
      </Card>

      <Card className="space-y-2">
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck aria-hidden="true" className="size-5" />
          {t("settings.privacy")}
        </CardTitle>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>{t("settings.privacy1")}</li>
          <li>{t("settings.privacy2")}</li>
          <li>{t("settings.privacy3")}</li>
        </ul>
      </Card>
    </div>
  );
}
