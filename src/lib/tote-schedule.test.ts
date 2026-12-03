import { describe, expect, it } from "vitest";
import { checkBlockedRange, closedReason, normalizeWeekdays, weekdayOf } from "./tote-schedule";

describe("tote schedule", () => {
  it("reads the weekday of a date", () => {
    expect(weekdayOf("2026-12-03")).toBe(4); // Thursday
    expect(weekdayOf("2026-12-06")).toBe(0); // Sunday
  });

  it("normalizes weekdays", () => {
    expect(normalizeWeekdays([6, 0, 0, 7, -1, "3", 2.5])).toEqual([0, 3, 6]);
    expect(normalizeWeekdays(null)).toEqual([]);
  });

  it("explains closed days", () => {
    expect(closedReason("2026-12-06", [0], [])).toBe("Closed on Sundays");
    expect(closedReason("2026-12-24", [], [{ start_date: "2026-12-24", end_date: "2026-12-26", note: "Holidays" }])).toBe("Unavailable: Holidays");
    expect(closedReason("2026-12-26", [], [{ start_date: "2026-12-24", end_date: "2026-12-26" }])).toBe("Unavailable that day");
    expect(closedReason("2026-12-27", [0, 6].filter((d) => d === 1), [{ start_date: "2026-12-24", end_date: "2026-12-26" }])).toBeNull();
    expect(closedReason("", [0], [])).toBeNull();
  });

  it("checks a blocked range", () => {
    expect(checkBlockedRange("2026-12-10", "2026-12-12", "2026-12-03")).toEqual({ ok: true });
    expect(checkBlockedRange("2026-12-12", "2026-12-10", "2026-12-03").ok).toBe(false);
    expect(checkBlockedRange("2026-11-01", "2026-11-02", "2026-12-03").ok).toBe(false);
    expect(checkBlockedRange("2026-12-10", "2028-01-01", "2026-12-03").ok).toBe(false);
  });
});
