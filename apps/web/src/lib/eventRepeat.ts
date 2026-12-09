import { localInputToIso } from "./tz";

export type RepeatFreq = "none" | "daily" | "weekly" | "monthly" | "yearly";
export const WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export interface RepeatState {
  freq: RepeatFreq;
  days: Weekday[]; // weekly only
  until: string; // "YYYY-MM-DD" (last day, inclusive) or ""
}

/** Weekday code of a local "YYYY-MM-DD..." input value. */
export function weekdayOf(localInput: string): Weekday {
  const [y = 1970, m = 1, d = 1] = localInput.slice(0, 10).split("-").map(Number);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return WEEKDAYS[(js + 6) % 7] ?? "MO";
}

/** RRULE text for the API (null = does not repeat). UNTIL is the end of the chosen day in the user's zone. */
export function buildRule(r: RepeatState, startLocal: string, timeZone: string): string | null {
  if (r.freq === "none") return null;
  const parts = [`FREQ=${r.freq.toUpperCase()}`];
  if (r.freq === "weekly") {
    const days = r.days.length ? r.days : [weekdayOf(startLocal)];
    parts.push(`BYDAY=${WEEKDAYS.filter((d) => days.includes(d)).join(",")}`);
  }
  if (r.until) {
    const iso = localInputToIso(`${r.until}T23:59`, timeZone);
    if (iso) parts.push(`UNTIL=${iso.replace(/[-:]/g, "").replace(/\.\d+/, "")}`);
  }
  return parts.join(";");
}

/** Reads a stored rule back into the form (unknown parts are ignored). */
export function parseRule(rule: string | null | undefined, timeZone: string): RepeatState {
  const none: RepeatState = { freq: "none", days: [], until: "" };
  if (!rule) return none;
  const map = new Map(
    rule
      .replace(/^RRULE:/i, "")
      .split(";")
      .map((p) => p.split("=") as [string, string]),
  );
  const freq = (map.get("FREQ") ?? "").toLowerCase();
  if (!["daily", "weekly", "monthly", "yearly"].includes(freq)) return none;
  const days = (map.get("BYDAY") ?? "").split(",").filter((d): d is Weekday => (WEEKDAYS as readonly string[]).includes(d));
  let until = "";
  const u = map.get("UNTIL");
  if (u) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(u);
    if (m) {
      const instant = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0), Number(m[6] ?? 0)));
      until = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
    }
  }
  return { freq: freq as RepeatFreq, days, until };
}
