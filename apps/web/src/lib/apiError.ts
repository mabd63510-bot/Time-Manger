import { ApiError } from "@time-manger/contracts";
import type { TFunction } from "i18next";

/**
 * User-facing text for a failed API call. Known machine codes (import_busy, ai_off, ...) have translated
 * messages under `apiError.<code>`; anything else shows the server's own message.
 */
export function apiErrorText(t: TFunction, e: unknown): string {
  if (e instanceof ApiError) {
    const key = `apiError.${e.code}`;
    const text = t(key, { defaultValue: "" });
    return text || e.message;
  }
  if (e instanceof Error) return e.message;
  return String(e);
}

export function isApiCode(e: unknown, ...codes: string[]): boolean {
  return e instanceof ApiError && codes.includes(e.code);
}
