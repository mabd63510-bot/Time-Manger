import { afterEach, describe, expect, it } from "vitest";
import {
  ONBOARDING_KEY,
  STEPS,
  clampStep,
  formatGb,
  isFirstRun,
  loadState,
  parseState,
  restartState,
  saveState,
  stepAfter,
} from "./onboarding";

afterEach(() => window.localStorage.clear());

describe("onboarding state", () => {
  it("is a first run only when nothing is saved", () => {
    expect(isFirstRun(loadState())).toBe(true);
    saveState({ status: "skipped", step: 2, ai: "none" });
    expect(isFirstRun(loadState())).toBe(false);
  });

  it("round-trips and resumes at the saved step", () => {
    saveState({ status: "in_progress", step: 3, ai: "ollama" });
    expect(loadState()).toEqual({ status: "in_progress", step: 3, ai: "ollama" });
  });

  it("repairs corrupt or out-of-range data", () => {
    expect(parseState("{not json")).toBeNull();
    expect(parseState("null")).toBeNull();
    expect(parseState('{"status":"x","step":99,"ai":"cloud"}')).toEqual({ status: "in_progress", step: STEPS.length - 1, ai: "none" });
    expect(clampStep(-4)).toBe(0);
    expect(clampStep("2")).toBe(0);
  });

  it("restarts at the first step but keeps the AI choice", () => {
    expect(restartState({ status: "completed", step: 5, ai: "ollama" })).toEqual({ status: "in_progress", step: 0, ai: "ollama" });
    expect(restartState(null).ai).toBe("none");
  });

  it("never moves outside the steps", () => {
    expect(stepAfter(0, -1)).toBe(0);
    expect(stepAfter(STEPS.length - 1, 1)).toBe(STEPS.length - 1);
    expect(stepAfter(1, 1)).toBe(2);
  });

  it("passes over hidden steps (the AI step in the Android app)", () => {
    const ai = STEPS.indexOf("ai");
    expect(stepAfter(ai - 1, 1, ["ai"])).toBe(ai + 1);
    expect(stepAfter(ai + 1, -1, ["ai"])).toBe(ai - 1);
    expect(stepAfter(ai - 1, 1)).toBe(ai);
  });

  it("uses the documented key and formats memory", () => {
    saveState({ status: "completed", step: 5, ai: "none" });
    expect(window.localStorage.getItem(ONBOARDING_KEY)).toContain("completed");
    expect(formatGb(15.34)).toBe("15.3");
    expect(formatGb(null)).toBeNull();
  });
});
