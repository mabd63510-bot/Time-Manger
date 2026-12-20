import { api } from "@time-manger/contracts";
import { notifyDataChanged } from "../data/events";

/**
 * When a screen finds the backend unreachable (laptop backend stopped, phone cable out), keep checking the health
 * endpoint with a short back-off and refresh every open screen as soon as it answers again, so nobody has to press
 * "Try again". Checks pause while the app is hidden and run at once when it comes back to the front or goes online.
 */
export const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 15_000, 30_000] as const;

let watching = false;
let attempt = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function schedule(): void {
  if (timer !== null) clearTimeout(timer);
  const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]!;
  attempt += 1;
  timer = setTimeout(() => void check(), delay);
}

async function check(): Promise<void> {
  timer = null;
  if (!watching) return;
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    schedule();
    return;
  }
  try {
    await api.health();
  } catch {
    schedule();
    return;
  }
  watching = false;
  attempt = 0;
  notifyDataChanged();
}

function checkNow(): void {
  if (!watching) return;
  if (timer !== null) clearTimeout(timer);
  attempt = 0;
  void check();
}

/** Call when a request failed because the backend could not be reached. Safe to call many times. */
export function backendLost(): void {
  if (!listening && typeof window !== "undefined") {
    listening = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") checkNow();
    });
    window.addEventListener("online", checkNow);
  }
  if (watching) return;
  watching = true;
  attempt = 0;
  schedule();
}

/** For tests. */
export function isWatching(): boolean {
  return watching;
}
export function resetRecovery(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  watching = false;
  attempt = 0;
}
