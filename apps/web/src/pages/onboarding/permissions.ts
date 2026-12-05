/**
 * Browser permission helpers for onboarding. The request functions are called only from an explicit
 * button click; reading the current state never prompts.
 */
export type PermState = "granted" | "denied" | "unknown" | "unsupported" | "no_device" | "error";

export function notificationsSupported(): boolean {
  return typeof Notification !== "undefined";
}

export function readNotificationState(): PermState {
  if (!notificationsSupported()) return "unsupported";
  return Notification.permission === "granted" ? "granted" : Notification.permission === "denied" ? "denied" : "unknown";
}

export async function requestNotifications(): Promise<PermState> {
  if (!notificationsSupported()) return "unsupported";
  try {
    const result = await Notification.requestPermission();
    return result === "granted" ? "granted" : result === "denied" ? "denied" : "unknown";
  } catch {
    return "error";
  }
}

export function microphoneSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** Reads the microphone state without prompting (Permissions API; "unknown" where unavailable). */
export async function readMicrophoneState(): Promise<PermState> {
  if (!microphoneSupported()) return "unsupported";
  try {
    const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
    return status.state === "granted" ? "granted" : status.state === "denied" ? "denied" : "unknown";
  } catch {
    return "unknown";
  }
}

/** Asks once, then releases the microphone immediately: onboarding never records. */
export async function requestMicrophone(): Promise<PermState> {
  if (!microphoneSupported()) return "unsupported";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    return "granted";
  } catch (e) {
    const name = e instanceof DOMException ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") return "denied";
    if (name === "NotFoundError" || name === "OverconstrainedError") return "no_device";
    return "error";
  }
}
