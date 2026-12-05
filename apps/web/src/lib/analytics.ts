import type { AnalyticsSummary } from "@time-manger/contracts";

export interface Bar {
  key: string;
  value: number;
}

/** Width in percent of `value` against the largest value (0 when everything is 0). */
export function barPercent(value: number, max: number): number {
  return max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
}

/** Hours and minutes parts of a number of minutes. */
export function splitMinutes(total: number): { h: number; m: number } {
  const r = Math.round(total);
  return { h: Math.floor(r / 60), m: r % 60 };
}

export function deadlineSegments(d: AnalyticsSummary["deadlines"]): Bar[] {
  return [
    { key: "met", value: d.met },
    { key: "late", value: d.completed_late },
    { key: "missed", value: d.missed },
    { key: "open", value: d.open },
  ];
}

/** Local-day `YYYY-MM-DD` for an instant in a time zone (en-CA formats as ISO). */
export function localDay(now: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Shift a `YYYY-MM-DD` day by whole days (calendar arithmetic, no time zone involved). */
export function shiftDay(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Busiest hours as chart columns in time order; the caller reverses them for right-to-left layouts. */
export function hourColumns(h: AnalyticsSummary["busiest_hours"]): { hour: number; work: number; event: number; total: number }[] {
  return h.hours.map((x) => ({ hour: x.hour, work: x.work_minutes, event: x.event_minutes, total: x.total_minutes }));
}
