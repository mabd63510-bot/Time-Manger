/**
 * First-run onboarding state (Phase 14, R-221).
 *
 * Profile, language, time zone and work hours are saved through the preferences/profile API. Only
 * the wizard's own progress (which step, skipped or finished, the AI choice) is kept here, in the
 * browser's local storage next to the saved language choice. Nothing leaves the device.
 */
export const ONBOARDING_KEY = "tm-onboarding";
export const THEME_KEY = "tm-theme";

export const STEPS = ["welcome", "profile", "language", "ai", "permissions", "finish"] as const;
export type StepId = (typeof STEPS)[number];

export type OnboardingStatus = "in_progress" | "skipped" | "completed";
export type AiChoice = "none" | "ollama";

export interface OnboardingState {
  status: OnboardingStatus;
  step: number;
  ai: AiChoice;
}

/** What to do when the app opens: only a browser with no saved state is a first run. */
export function isFirstRun(state: OnboardingState | null): boolean {
  return state === null;
}

export function clampStep(n: unknown): number {
  const v = typeof n === "number" && Number.isInteger(n) ? n : 0;
  return Math.min(Math.max(v, 0), STEPS.length - 1);
}

export function parseState(raw: string | null): OnboardingState | null {
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw) as Partial<OnboardingState> | null;
    if (!v || typeof v !== "object") return null;
    const status: OnboardingStatus = v.status === "skipped" || v.status === "completed" ? v.status : "in_progress";
    return { status, step: clampStep(v.step), ai: v.ai === "ollama" ? "ollama" : "none" };
  } catch {
    return null;
  }
}

export function loadState(): OnboardingState | null {
  try {
    return parseState(window.localStorage.getItem(ONBOARDING_KEY));
  } catch {
    return null;
  }
}

export function saveState(state: OnboardingState): void {
  try {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: onboarding simply is not remembered */
  }
}

/** Re-opening from Settings starts again at the first step but keeps the earlier AI choice. */
export function restartState(prev: OnboardingState | null): OnboardingState {
  return { status: "in_progress", step: 0, ai: prev?.ai ?? "none" };
}

export function stepAfter(step: number, dir: 1 | -1, hidden: readonly StepId[] = []): number {
  let next = clampStep(step + dir);
  // Hidden steps (the AI step in the Android app while ASTA is on hold there) are passed over.
  while (hidden.includes(STEPS[next]!) && next !== clampStep(next + dir)) next = clampStep(next + dir);
  return next;
}

export type Theme = "light";
export function saveTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
}

/** Gigabytes with one decimal, or null when the value is unknown. */
export function formatGb(v: number | null | undefined): string | null {
  return typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : null;
}
