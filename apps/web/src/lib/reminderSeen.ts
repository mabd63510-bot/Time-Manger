/**
 * Which due reminders the in-app pop-up has already shown, kept on this device so a reminder that was shown (or closed)
 * does not pop up again after a reload or an app restart. Keys are `<reminder id>:<due_at>`, so a snoozed reminder that
 * becomes due again shows once more. Only the newest entries are kept.
 */
export const SEEN_KEY = "tm-reminders-seen";
export const SEEN_MAX = 300;

export function loadSeen(): Set<string> {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function saveSeen(seen: Set<string>): void {
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-SEEN_MAX)));
  } catch {
    /* storage unavailable: the pop-up may show again after a restart */
  }
}
