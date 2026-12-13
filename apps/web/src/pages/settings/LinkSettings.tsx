import type { PreferencesOut, PreferencesUpdate } from "@time-manger/contracts";
import { Card, CardTitle, Select, Switch } from "@time-manger/ui";
import { Link2 } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { InlineError } from "../../components/common";
import { usePrefs } from "../../data/prefs";
import { errorMessage } from "../../data/useResource";
import { DEADLINE_OPTIONS, REMIND_OPTIONS } from "../../lib/eventLink";

type Flag = "link_deadline_before_event" | "link_remind" | "link_take_category";
type Minutes = "link_deadline_minutes" | "link_remind_minutes";

/** The defaults for a task linked to an event: deadline before it, a reminder if not done, its category. */
export function LinkSettings({ prefs }: { prefs: PreferencesOut }) {
  const { t } = useTranslation();
  const { update } = usePrefs();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(patch: PreferencesUpdate) {
    setError(null);
    setSaved(false);
    try {
      await update(patch);
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card className="space-y-3" data-testid="link-settings">
      <CardTitle className="flex items-center gap-2">
        <Link2 aria-hidden="true" className="size-5" />
        {t("link.settingsTitle")}
      </CardTitle>
      <p className="text-sm">{t("link.settingsText")}</p>
      <ul className="divide-y divide-subtle">
        <Row flag="link_deadline_before_event" label={t("link.setDeadline")} minutes="link_deadline_minutes" options={DEADLINE_OPTIONS} prefs={prefs} save={save} />
        <Row flag="link_remind" label={t("link.setRemind")} minutes="link_remind_minutes" options={REMIND_OPTIONS} prefs={prefs} save={save} />
        <Row flag="link_take_category" label={t("link.setCategory")} prefs={prefs} save={save} />
      </ul>
      {error ? <InlineError>{error}</InlineError> : null}
      <p role="status" className="text-sm font-medium">
        {saved ? t("link.saved") : ""}
      </p>
    </Card>
  );
}

function Row({
  flag,
  label,
  minutes,
  options,
  prefs,
  save,
}: {
  flag: Flag;
  label: string;
  minutes?: Minutes;
  options?: readonly number[];
  prefs: PreferencesOut;
  save: (p: PreferencesUpdate) => Promise<void>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const on = prefs[flag];
  const value = minutes ? prefs[minutes] : null;
  const shown = options && value !== null && !options.includes(value) ? [...options, value].sort((a, b) => a - b) : options;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <label htmlFor={id} className="min-w-0 flex-1 text-sm font-medium">
        {label}
      </label>
      {minutes && shown ? (
        <Select
          aria-label={label}
          className="h-9 w-auto"
          value={String(value)}
          disabled={!on}
          onChange={(e) => void save({ [minutes]: Number(e.target.value) })}
        >
          {shown.map((m) => (
            <option key={m} value={m}>
              {options!.includes(m) ? t(`link.before.m${m}`) : t("reminders.offset.before", { minutes: m })}
            </option>
          ))}
        </Select>
      ) : null}
      <Switch id={id} checked={on} onCheckedChange={(v) => void save({ [flag]: v })} />
    </li>
  );
}
