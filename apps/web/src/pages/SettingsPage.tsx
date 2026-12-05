import type { PreferencesOut, PreferencesUpdate } from "@time-manger/contracts";
import { Button, Card, CardTitle, Input, PageHeader, SegmentedControl, Select, Tabs, TabsContent, TabsList, TabsTrigger } from "@time-manger/ui";
import { CalendarClock, Palette, Rocket, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ErrorState, Field, InlineError } from "../components/common";
import { usePrefs } from "../data/prefs";
import { errorMessage } from "../data/useResource";
import { isLocale, locales, setLocale, type Locale } from "../i18n";
import { isValidTimeZone } from "../lib/tz";
import { AiSettings } from "./settings/AiSettings";
import { AuditSettings } from "./settings/AuditSettings";
import { CategoriesSettings } from "./settings/CategoriesSettings";
import { DataSettings } from "./settings/DataSettings";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function zoneList(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { prefs, error, reload, update } = usePrefs();
  const current: Locale = isLocale(i18n.language) ? i18n.language : "en";
  return (
    <div className="space-y-4">
      <PageHeader description={t("settings.intro")} />
      <Tabs defaultValue="general">
        <TabsList aria-label={t("settings.sections")} className="flex-wrap">
          <TabsTrigger value="general">{t("settings.tabGeneral")}</TabsTrigger>
          <TabsTrigger value="categories">{t("settings.tabCategories")}</TabsTrigger>
          <TabsTrigger value="ai">{t("settings.tabAi")}</TabsTrigger>
          <TabsTrigger value="data">{t("settings.tabData")}</TabsTrigger>
          <TabsTrigger value="audit">{t("settings.tabAudit")}</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-4">
          <Card className="space-y-3">
            <CardTitle>{t("settings.language")}</CardTitle>
            <p className="text-sm">{t("settings.languageText")}</p>
            <SegmentedControl<Locale>
              aria-label={t("common.language")}
              value={current}
              onChange={(l) => {
                setLocale(l);
                // Also saved as the preference (applies on first launch); a failure here is not fatal.
                void update({ locale: l }).catch(() => undefined);
              }}
              options={locales.map((l) => ({ value: l, label: t(`languages.name.${l}`), lang: l }))}
            />
          </Card>

          {error ? <ErrorState error={error} onRetry={reload} /> : null}
          {prefs ? <PreferencesForm prefs={prefs} /> : null}

          <Card className="space-y-2">
            <CardTitle className="flex items-center gap-2">
              <Palette aria-hidden="true" className="size-5" />
              {t("settings.theme")}
            </CardTitle>
            <p className="text-sm">{t("settings.themeText")}</p>
          </Card>

          <SetupGuideCard />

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
        </TabsContent>

        <TabsContent value="categories">
          <CategoriesSettings />
        </TabsContent>
        <TabsContent value="ai">
          <AiSettings />
        </TabsContent>
        <TabsContent value="data">
          <DataSettings />
        </TabsContent>
        <TabsContent value="audit">
          <AuditSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function SetupGuideCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Card className="space-y-2">
      <CardTitle className="flex items-center gap-2">
        <Rocket aria-hidden="true" className="size-5" />
        {t("onboarding.settings.title")}
      </CardTitle>
      <p className="text-sm">{t("onboarding.settings.text")}</p>
      <Button variant="secondary" onClick={() => void navigate("/onboarding")}>
        {t("onboarding.settings.rerun")}
      </Button>
    </Card>
  );
}

function PreferencesForm({ prefs }: { prefs: PreferencesOut }) {
  const { t } = useTranslation();
  const { update } = usePrefs();
  const [timezone, setTimezone] = useState(prefs.timezone);
  const [weekStart, setWeekStart] = useState(prefs.week_start);
  const [slot, setSlot] = useState(String(prefs.default_slot_minutes));
  const [workStart, setWorkStart] = useState(prefs.work_start);
  const [workEnd, setWorkEnd] = useState(prefs.work_end);
  const [days, setDays] = useState<number[]>(prefs.work_days);
  const [buffer, setBuffer] = useState(String(prefs.buffer_minutes));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const zones = zoneList();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    setSaveError(null);
    const found: Record<string, string> = {};
    if (!isValidTimeZone(timezone)) found["timezone"] = t("settings.errTimezone");
    if (workStart >= workEnd) found["work"] = t("settings.errWorkHours");
    const b = Number(buffer);
    if (!Number.isInteger(b) || b < 0 || b > 240) found["buffer"] = t("settings.errBuffer");
    if (days.length === 0) found["days"] = t("settings.errDays");
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const patch: PreferencesUpdate = {
      timezone,
      week_start: weekStart,
      default_slot_minutes: Number(slot) as 15 | 30 | 60,
      work_start: workStart,
      work_end: workEnd,
      work_days: [...days].sort(),
      buffer_minutes: b,
    };
    setBusy(true);
    try {
      await update(patch);
      setSaved(true);
    } catch (ex) {
      setSaveError(errorMessage(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4">
      <CardTitle className="flex items-center gap-2">
        <CalendarClock aria-hidden="true" className="size-5" />
        {t("settings.planning")}
      </CardTitle>
      <p className="text-sm">{t("settings.planningText")}</p>
      <form className="space-y-3" noValidate onSubmit={(e) => void submit(e)}>
        <div className="grid gap-3 md:grid-cols-2">
          <Field id="pref-tz" label={t("settings.timezone")} error={errors["timezone"]}>
            <Input id="pref-tz" dir="ltr" list="pref-tz-list" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
            <datalist id="pref-tz-list">
              {zones.map((z) => (
                <option key={z} value={z} />
              ))}
            </datalist>
          </Field>
          <Field id="pref-week" label={t("settings.weekStart")}>
            <Select id="pref-week" value={weekStart} onChange={(e) => setWeekStart(e.target.value as PreferencesOut["week_start"])}>
              {(["sunday", "monday", "saturday"] as const).map((d) => (
                <option key={d} value={d}>
                  {t(`weekday.${d}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="pref-slot" label={t("settings.blockLabel")} hint={t("settings.blockHint")}>
            <Select id="pref-slot" value={slot} onChange={(e) => setSlot(e.target.value)}>
              {["15", "30", "60"].map((m) => (
                <option key={m} value={m}>
                  {t("calendar.minutes", { n: m })}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="pref-start" label={t("settings.workStart")} error={errors["work"]}>
            <Input id="pref-start" type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
          </Field>
          <Field id="pref-end" label={t("settings.workEnd")}>
            <Input id="pref-end" type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
          </Field>
          <Field id="pref-buffer" label={t("settings.buffer")} error={errors["buffer"]}>
            <Input id="pref-buffer" inputMode="numeric" value={buffer} onChange={(e) => setBuffer(e.target.value)} />
          </Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("settings.workDays")}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {DAYS.map((d) => (
              <label key={d} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={days.includes(d)}
                  onChange={(e) => setDays((cur) => (e.target.checked ? [...cur, d] : cur.filter((x) => x !== d)))}
                />
                {t(`weekday.d${d}`)}
              </label>
            ))}
          </div>
          {errors["days"] ? (
            <p role="alert" className="text-xs font-medium text-status-missed">
              {errors["days"]}
            </p>
          ) : null}
        </fieldset>
        {saveError ? <InlineError>{saveError}</InlineError> : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>
            {t("settings.save")}
          </Button>
          <p role="status" className="text-sm font-medium">
            {saved ? t("settings.saved") : ""}
          </p>
        </div>
      </form>
    </Card>
  );
}
