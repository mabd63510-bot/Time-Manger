import { api } from "@time-manger/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onDataChanged } from "../data/events";
import { RETRY_DELAYS_MS, backendLost, isWatching, resetRecovery } from "./backendRecovery";

describe("backendRecovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetRecovery();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    resetRecovery();
  });

  it("keeps checking with back-off and refreshes the screens once the backend answers", async () => {
    const health = vi.spyOn(api, "health").mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down")).mockResolvedValue({ status: "ok", version: "x", ai: "off" });
    const refreshed = vi.fn();
    const off = onDataChanged(refreshed);
    backendLost();
    backendLost(); // a second failing screen does not start a second watcher
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]);
    expect(health).toHaveBeenCalledTimes(1);
    expect(refreshed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[1]);
    expect(health).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[2]);
    expect(health).toHaveBeenCalledTimes(3);
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(isWatching()).toBe(false);
    off();
  });

  it("does nothing until a request has failed", async () => {
    const health = vi.spyOn(api, "health");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(health).not.toHaveBeenCalled();
  });
});
