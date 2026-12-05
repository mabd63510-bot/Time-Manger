import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { intlLocale } from ".";
import { usePrefs } from "../data/prefs";

/** Locale-aware date/time formatting through Intl, in the time zone from the preferences. */
export function useFormat() {
  const { i18n } = useTranslation();
  const { timeZone } = usePrefs();
  const lng = intlLocale(i18n.language);
  return useMemo(() => {
    const time = new Intl.DateTimeFormat(lng, { hour: "2-digit", minute: "2-digit", timeZone });
    const day = new Intl.DateTimeFormat(lng, { weekday: "short", day: "numeric", month: "short", timeZone });
    const long = new Intl.DateTimeFormat(lng, { weekday: "long", day: "numeric", month: "long", timeZone });
    const dayTime = new Intl.DateTimeFormat(lng, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone,
    });
    const num = new Intl.NumberFormat(lng, { maximumFractionDigits: 1 });
    const d = (x: Date | string) => (typeof x === "string" ? new Date(x) : x);
    return {
      time: (x: Date | string) => time.format(d(x)),
      timeRange: (a: Date | string, b: Date | string) => `${time.format(d(a))}–${time.format(d(b))}`,
      day: (x: Date | string) => day.format(d(x)),
      long: (x: Date | string) => long.format(d(x)),
      dayTime: (x: Date | string) => dayTime.format(d(x)),
      num: (n: number) => num.format(n),
      timeZone,
    };
  }, [lng, timeZone]);
}
