import { useTranslation } from "react-i18next";
import { useFormat } from "./useFormat";

/** "1 h 5 min" style duration in the active language. */
export function useMinutes() {
  const { t } = useTranslation();
  const fmt = useFormat();
  return (total: number): string => {
    const r = Math.round(total);
    const h = Math.floor(r / 60);
    const m = r % 60;
    if (h === 0) return t("analytics.min", { n: fmt.num(m) });
    return m === 0 ? t("analytics.hour", { n: fmt.num(h) }) : t("analytics.hourMin", { h: fmt.num(h), m: fmt.num(m) });
  };
}
