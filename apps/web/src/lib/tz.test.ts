import { addDays, instantToWall, isoToLocalInput, localInputToIso, startOfDay, tzOffsetMs, wallToInstant } from "./tz";

const JLM = "Asia/Jerusalem";

describe("time zone helpers", () => {
  it("computes the Jerusalem offset in winter (+2) and summer (+3)", () => {
    expect(tzOffsetMs(Date.parse("2026-01-15T12:00:00Z"), JLM)).toBe(2 * 3600_000);
    expect(tzOffsetMs(Date.parse("2026-07-15T12:00:00Z"), JLM)).toBe(3 * 3600_000);
  });

  it("converts a wall-clock input to a UTC ISO string and back", () => {
    expect(localInputToIso("2026-07-15T09:30", JLM)).toBe("2026-07-15T06:30:00.000Z");
    expect(isoToLocalInput("2026-07-15T06:30:00Z", JLM)).toBe("2026-07-15T09:30");
    expect(localInputToIso("2026-01-15T09:30", JLM)).toBe("2026-01-15T07:30:00.000Z");
  });

  it("handles the spring-forward day (Israel DST starts 2026-03-27)", () => {
    // 08:00 local after the change is UTC+3.
    expect(localInputToIso("2026-03-27T08:00", JLM)).toBe("2026-03-27T05:00:00.000Z");
    // Day before is still +2.
    expect(localInputToIso("2026-03-26T08:00", JLM)).toBe("2026-03-26T06:00:00.000Z");
    // Midnight of the change day is still +2; the day is 23 hours long.
    const start = startOfDay(new Date("2026-03-27T10:00:00Z"), JLM);
    expect(start.toISOString()).toBe("2026-03-26T22:00:00.000Z");
    expect(addDays(start, 1, JLM).toISOString()).toBe("2026-03-27T21:00:00.000Z");
  });

  it("round-trips instants through the wall-clock shift", () => {
    const iso = "2026-10-24T20:15:00.000Z"; // 23:15 local, just before the autumn change (01:xx repeats and is ambiguous)
    expect(wallToInstant(instantToWall(iso, JLM), JLM).toISOString()).toBe(iso);
  });

  it("rejects malformed local input", () => {
    expect(localInputToIso("", JLM)).toBeNull();
    expect(localInputToIso("not a date", JLM)).toBeNull();
  });
});
