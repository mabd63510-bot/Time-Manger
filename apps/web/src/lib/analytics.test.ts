import { describe, expect, it } from "vitest";
import { barPercent, deadlineSegments, localDay, shiftDay, splitMinutes } from "./analytics";

describe("analytics helpers", () => {
  it("computes bar widths safely", () => {
    expect(barPercent(30, 120)).toBe(25);
    expect(barPercent(5, 0)).toBe(0);
    expect(barPercent(500, 100)).toBe(100);
  });
  it("splits minutes", () => {
    expect(splitMinutes(135)).toEqual({ h: 2, m: 15 });
    expect(splitMinutes(59.6)).toEqual({ h: 1, m: 0 });
  });
  it("orders the deadline segments met, late, missed, open", () => {
    expect(deadlineSegments({ met: 3, completed_late: 1, missed: 2, open: 4, total: 10 }).map((s) => [s.key, s.value])).toEqual([
      ["met", 3], ["late", 1], ["missed", 2], ["open", 4],
    ]);
  });
  it("shifts days across month and year ends", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-06-30", 7)).toBe("2026-07-07");
  });
  it("formats the local day in a zone", () => {
    expect(localDay(new Date("2026-06-30T22:30:00Z"), "Asia/Jerusalem")).toBe("2026-07-01");
    expect(localDay(new Date("2026-06-30T22:30:00Z"), "UTC")).toBe("2026-06-30");
  });
});
