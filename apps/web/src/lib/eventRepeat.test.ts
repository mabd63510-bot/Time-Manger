import { describe, expect, it } from "vitest";
import { buildRule, parseRule, weekdayOf } from "./eventRepeat";

describe("event repeat", () => {
  it("knows the weekday of a date", () => {
    expect(weekdayOf("2026-12-07T20:30")).toBe("MO");
    expect(weekdayOf("2026-12-13")).toBe("SU");
  });

  it("builds a weekly rule on several days until the end of the month", () => {
    const rule = buildRule({ freq: "weekly", days: ["TU", "MO"], until: "2026-12-31" }, "2026-12-07T20:30", "Asia/Jerusalem");
    expect(rule).toBe("FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=20261231T215900Z");
  });

  it("uses the start day when no weekday is picked, and none means no rule", () => {
    expect(buildRule({ freq: "weekly", days: [], until: "" }, "2026-12-08T19:30", "UTC")).toBe("FREQ=WEEKLY;BYDAY=TU");
    expect(buildRule({ freq: "none", days: [], until: "" }, "2026-12-08T19:30", "UTC")).toBeNull();
    expect(buildRule({ freq: "yearly", days: ["MO"], until: "" }, "2026-12-08T19:30", "UTC")).toBe("FREQ=YEARLY");
  });

  it("reads a stored rule back", () => {
    expect(parseRule("FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=20261231T215900Z", "Asia/Jerusalem")).toEqual({ freq: "weekly", days: ["MO", "TU"], until: "2026-12-31" });
    expect(parseRule(null, "UTC").freq).toBe("none");
  });
});
