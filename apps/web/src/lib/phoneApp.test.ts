import { afterEach, describe, expect, it, vi } from "vitest";
import { ANDROID_UA_TAG, astaShown, isAndroidApp } from "./phoneApp";

describe("phoneApp", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (globalThis as { Capacitor?: unknown }).Capacitor;
  });

  it("is not the Android app in a normal browser, so ASTA is shown", () => {
    expect(isAndroidApp()).toBe(false);
    expect(astaShown()).toBe(true);
  });

  it("recognises the Capacitor bridge and hides ASTA (on hold on the phone)", () => {
    (globalThis as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(isAndroidApp()).toBe(true);
    expect(astaShown()).toBe(false);
  });

  it("recognises the user-agent tag the Android app appends (dev-server debug builds)", () => {
    vi.stubGlobal("navigator", { userAgent: `Mozilla/5.0 (Linux; Android 17; wv) ${ANDROID_UA_TAG}` });
    expect(isAndroidApp()).toBe(true);
    expect(astaShown()).toBe(false);
  });
});
