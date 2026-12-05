import { api, type PreferencesOut, type PreferencesUpdate } from "@time-manger/contracts";
import { Input, Select } from "@time-manger/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState, Field } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { errorMessage, useResource } from "../../data/useResource";
import { browserTimeZone, isValidTimeZone } from "../../lib/tz";
import { StepFrame } from "./StepFrame";
import type { StepProps } from "./types";

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

function zoneList(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

export function ProfileStep(props: StepProps) {
  const { prefs, error, reload } = usePrefs();
  const profile = useResource(() => api.profile.get(), []);
  if (error || profile.error) return <ErrorState error={error ?? profile.error} onRetry={() => (error ? reload() : profile.reload())} />;
  if (!prefs || !profile.data) return null;
  return <ProfileForm {...props} prefs={prefs} name={profile.data.display_name} />;
}

function ProfileForm({ prefs, name: savedName, headingRef, onBack, onNext }: StepProps & { prefs: PreferencesOut; name: string }) {
  const { t } = useTranslation();
  const { update } = usePrefs();
  const detected = browserTimeZone();
  // A device that still has the default UTC zone is offered its detected zone instead.
  const suggest = prefs.timezone === "UTC" && detected !== "UTC" && isValidTimeZone(detected);
  const [name, setName] = useState(savedName);
  const [timezone, setTimezone] = useState(suggest ? detected : prefs.timezone);
  const [weekStart, setWeekStart] = useState(prefs.week_start);
  const [workStart, setWorkStart] = useState(prefs.work_start);
  const [workEnd, setWorkEnd] = useState(prefs.work_end);
  const [days, setDays] = useState<number[]>(prefs.work_days);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const zones = zoneList();

  async function save() {
    setSaveError(null);
    const found: Record<string, string> = {};
    if (!isValidTimeZone(timezone)) found["timezone"] = t("settings.errTimezone");
    if (workStart >= workEnd) found["work"] = t("settings.errWorkHours");
    if (days.length === 0) found["days"] = t("settings.errDays");
    if (name.trim().length > 100) found["name"] = t("onboarding.profile.errName");
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const patch: PreferencesUpdate = {
      timezone,
      week_start: weekStart,
      work_start: workStart,
      work_end: workEnd,
      work_days: [...days].sort(),
    };
    setBusy(true);
    try {
      await update(patch);
      await api.profile.update({ display_name: name.trim() });
      onNext();
    } catch (ex) {
      setSaveError(`${t("onboarding.saveFailed")} ${errorMessage(ex)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StepFrame title={t("onboarding.profile.title")} lead={t("onboarding.profile.lead")} headingRef={headingRef} onBack={onBack} onNext={save} busy={busy} error={saveError}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field id="ob-name" label={t("onboarding.profile.name")} hint={t("onboarding.profile.nameHint")} error={errors["name"]}>
          <Input id="ob-name" autoComplete="off" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="ob-tz" label={t("onboarding.profile.timezone")} hint={suggest ? t("onboarding.profile.detected", { zone: detected }) : undefined} error={errors["timezone"]}>
          <Input id="ob-tz" dir="ltr" list="ob-tz-list" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          <datalist id="ob-tz-list">
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Field>
        <Field id="ob-week" label={t("onboarding.profile.weekStart")}>
          <Select id="ob-week" value={weekStart} onChange={(e) => setWeekStart(e.target.value as PreferencesOut["week_start"])}>
            {(["sunday", "monday", "saturday"] as const).map((d) => (
              <option key={d} value={d}>
                {t(`weekday.${d}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div />
        <Field id="ob-start" label={t("onboarding.profile.workStart")} error={errors["work"]}>
          <Input id="ob-start" type="time" value={workStart} onChange={(e) => setWorkStart(e.target.value)} />
        </Field>
        <Field id="ob-end" label={t("onboarding.profile.workEnd")}>
          <Input id="ob-end" type="time" value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} />
        </Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("onboarding.profile.workDays")}</legend>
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
    </StepFrame>
  );
}
