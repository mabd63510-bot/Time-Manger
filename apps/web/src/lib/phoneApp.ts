/**
 * Is this the Android app (apps/mobile), and is ASTA shown there?
 *
 * ASTA (the chat panel, the AI and memory settings, the AI onboarding step and the on-device AI test card) is on hold for
 * the phone version (owner decision, 2026-12-15; docs/phone/status-and-differences.md). The code stays; it is only not
 * shown inside the Android app. Desktop and the browser are unchanged.
 *
 * The Android app is recognised by the Capacitor bridge (bundled pages) or by the user-agent tag that
 * apps/mobile/capacitor.config.json appends (also present when a debug build loads the laptop's dev server, where the
 * bridge is not injected).
 */
export const ANDROID_UA_TAG = "TimeMangerAndroid";

/** Flip to true to bring ASTA back in the Android app. */
const ASTA_ON_PHONE = false;

export function isAndroidApp(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return typeof navigator !== "undefined" && navigator.userAgent.includes(ANDROID_UA_TAG);
}

/** False inside the Android app while ASTA is on hold there; true everywhere else. */
export function astaShown(): boolean {
  return ASTA_ON_PHONE || !isAndroidApp();
}
