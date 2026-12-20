import { isAndroidApp } from "./phoneApp";

/**
 * Android app only: remember the screen the owner is on, and when Android brings the app back after killing it in the
 * background (apps/mobile AppStatePlugin sets window.__tmRestored), reopen that screen instead of Home. If a form was open
 * with typed text, that text is kept so it can be copied back (PhoneDraftNotice).
 */
export const LAST_SCREEN_KEY = "tm-last-screen";
export const DRAFT_KEY = "tm-last-draft";
/** Older than this, a remembered screen is not reopened. */
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface Draft {
  title: string;
  fields: { label: string; value: string }[];
  at: number;
}

function restoredByAndroid(): boolean {
  return (globalThis as { __tmRestored?: boolean }).__tmRestored === true;
}

export function rememberScreen(path: string, now = Date.now()): void {
  if (!isAndroidApp()) return;
  try {
    window.localStorage.setItem(LAST_SCREEN_KEY, JSON.stringify({ path, at: now }));
  } catch {
    /* storage unavailable */
  }
}

/** The screen to reopen, or null (not the Android app, not restored by Android, nothing recent, or not an app path). */
export function screenToRestore(now = Date.now()): string | null {
  if (!isAndroidApp() || !restoredByAndroid()) return null;
  try {
    const v = JSON.parse(window.localStorage.getItem(LAST_SCREEN_KEY) ?? "null") as { path?: unknown; at?: unknown } | null;
    if (!v || typeof v.path !== "string" || typeof v.at !== "number") return null;
    if (now - v.at > MAX_AGE_MS || !v.path.startsWith("/") || v.path.startsWith("//") || v.path.startsWith("/onboarding")) return null;
    return v.path;
  } catch {
    return null;
  }
}

/** Snapshot of the open dialog's typed text, taken when the app goes to the background. */
export function snapshotDraft(doc: Document = document, now = Date.now()): Draft | null {
  const dialog = Array.from(doc.querySelectorAll<HTMLDialogElement>("dialog[open]")).pop();
  if (!dialog) return null;
  const fields: Draft["fields"] = [];
  for (const el of Array.from(dialog.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea, input[type=text], input:not([type])"))) {
    const value = el.value.trim();
    if (!value) continue;
    const label = (el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? el.placeholder ?? "").trim();
    fields.push({ label, value });
  }
  if (fields.length === 0) return null;
  const title = (dialog.querySelector("h2")?.textContent ?? "").trim();
  return { title, fields, at: now };
}

export function saveDraft(d: Draft | null): void {
  if (!isAndroidApp()) return;
  try {
    if (d) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** The kept text, only after Android restored the app. */
export function draftToRestore(now = Date.now()): Draft | null {
  if (!isAndroidApp() || !restoredByAndroid()) return null;
  try {
    const d = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null") as Draft | null;
    if (!d || !Array.isArray(d.fields) || d.fields.length === 0 || now - d.at > MAX_AGE_MS) return null;
    return d;
  } catch {
    return null;
  }
}
