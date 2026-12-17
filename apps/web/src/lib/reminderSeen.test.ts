import { beforeEach, describe, expect, it } from "vitest";
import { SEEN_KEY, SEEN_MAX, loadSeen, saveSeen } from "./reminderSeen";

describe("reminderSeen", () => {
  beforeEach(() => window.localStorage.clear());

  it("survives a reload (saved, then loaded again)", () => {
    saveSeen(new Set(["r1:2026-12-17T08:00:00Z"]));
    expect(loadSeen().has("r1:2026-12-17T08:00:00Z")).toBe(true);
  });

  it("keeps only the newest entries", () => {
    saveSeen(new Set(Array.from({ length: SEEN_MAX + 20 }, (_, i) => `r${i}:t`)));
    const s = loadSeen();
    expect(s.size).toBe(SEEN_MAX);
    expect(s.has(`r${SEEN_MAX + 19}:t`)).toBe(true);
    expect(s.has("r0:t")).toBe(false);
  });

  it("ignores broken stored data", () => {
    window.localStorage.setItem(SEEN_KEY, "{not json");
    expect(loadSeen().size).toBe(0);
    window.localStorage.setItem(SEEN_KEY, JSON.stringify([1, "a:b"]));
    expect([...loadSeen()]).toEqual(["a:b"]);
  });
});
