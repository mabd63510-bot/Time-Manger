import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { intlLocale } from ".";

/** Locale-aware date/time formatting through Intl (no hand-formatted dates). */
export function useFormat() {
  const { i18n } = useTranslation();
  const lng = intlLocale(i18n.language);
  return useMemo(() => {
    const time = new Intl.DateTimeFormat(lng, { hour: "2-digit", minute: "2-digit" });
    const day = new Intl.DateTimeFormat(lng, { weekday: "short", day: "numeric", month: "short" });
    const long = new Intl.DateTimeFormat(lng, { weekday: "long", day: "numeric", month: "long" });
    const dayTime = new Intl.DateTimeFormat(lng, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const num = new Intl.NumberFormat(lng, { maximumFractionDigits: 1 });
    return {
      time: (d: Date) => time.format(d),
      timeRange: (a: Date, b: Date) => `${time.format(a)}–${time.format(b)}`,
      day: (d: Date) => day.format(d),
      long: (d: Date) => long.format(d),
      dayTime: (d: Date) => dayTime.format(d),
      num: (n: number) => num.format(n),
    };
  }, [lng]);
}
