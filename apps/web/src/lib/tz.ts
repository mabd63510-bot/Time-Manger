/** Time zone helpers built on Intl only (no date libraries). All instants travel as ISO with Z. */

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const partsCache = new Map<string, Intl.DateTimeFormat>();
function partsFormat(tz: string): Intl.DateTimeFormat {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsCache.set(tz, f);
  }
  return f;
}

/** Offset (ms) of `tz` from UTC at the given instant: wall-clock minus UTC. */
export function tzOffsetMs(instant: number, tz: string): number {
  const second = Math.floor(instant / 1000) * 1000;
  const p: Record<string, number> = {};
  for (const part of partsFormat(tz).formatToParts(new Date(second))) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  return asUtc - second;
}

/**
 * Shift an instant so that its UTC fields show the wall-clock time in `tz`.
 * FullCalendar runs with timeZone "UTC" and these shifted dates, which gives named-zone
 * display without a premium or third-party plugin.
 */
export function instantToWall(instant: Date | string | number, tz: string): Date {
  const ms = new Date(instant).getTime();
  return new Date(ms + tzOffsetMs(ms, tz));
}

/** Inverse of instantToWall: `wall` carries the wall-clock time in its UTC fields. */
export function wallToInstant(wall: Date | number, tz: string): Date {
  const w = typeof wall === "number" ? wall : wall.getTime();
  let guess = w - tzOffsetMs(w, tz);
  // Re-evaluate once so a guess near a DST change settles on the right offset.
  const off2 = tzOffsetMs(guess, tz);
  guess = w - off2;
  return new Date(guess);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DDTHH:mm" in the UTC fields of `wall` (value for <input type="datetime-local">). */
export function toLocalInput(wall: Date): string {
  return `${wall.getUTCFullYear()}-${pad(wall.getUTCMonth() + 1)}-${pad(wall.getUTCDate())}T${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}

/** "YYYY-MM-DDTHH:mm:ss" floating string (no offset) for FullCalendar in UTC mode. */
export function toFloating(wall: Date): string {
  return `${toLocalInput(wall)}:${pad(wall.getUTCSeconds())}`;
}

/** Parse a datetime-local / floating string as wall-clock time in UTC fields. Null if invalid. */
export function parseLocalInput(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const t = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
  return Number.isNaN(t) ? null : new Date(t);
}

/** datetime-local value in `tz` -> ISO string with Z. Null when the input is empty or invalid. */
export function localInputToIso(value: string, tz: string): string | null {
  const wall = parseLocalInput(value);
  return wall ? wallToInstant(wall, tz).toISOString() : null;
}

/** ISO instant -> datetime-local value in `tz`. */
export function isoToLocalInput(iso: string, tz: string): string {
  return toLocalInput(instantToWall(iso, tz));
}

/** Date-only helper: start of the wall-clock day containing `instant` in `tz`, as an instant. */
export function startOfDay(instant: Date, tz: string): Date {
  const w = instantToWall(instant, tz);
  return wallToInstant(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()), tz);
}

export function addDays(instant: Date, days: number, tz: string): Date {
  const w = instantToWall(instant, tz);
  return wallToInstant(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + days, w.getUTCHours(), w.getUTCMinutes()), tz);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
