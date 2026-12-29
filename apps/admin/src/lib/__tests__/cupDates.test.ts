import { describe, expect, it } from "vitest";
import { fromMoment, showMoment, toMoment } from "../cupDates";

describe("cup dates", () => {
  it("reads and writes Persian dates in Tehran time", () => {
    const start = "2027-01-01T20:30:00.000Z";
    expect(toMoment(start)).toEqual({ year: 1405, month: 10, day: 12, time: "00:00" });
    expect(fromMoment({ year: 1405, month: 10, day: 12, time: "00:00" })).toBe(start);
    expect(fromMoment({ year: 1405, month: 10, day: 12, time: "18:45" })).toBe("2027-01-02T15:15:00.000Z");
  });
  it("shows a midnight end as the last minute of the day before", () => {
    const end = "2027-01-08T20:30:00.000Z";
    expect(toMoment(end, true)).toEqual({ year: 1405, month: 10, day: 18, time: "23:59" });
    expect(fromMoment(toMoment(end, true), true)).toBe(end);
    expect(showMoment(end, true)).toContain("۱۸ دی");
  });
  it("returns every day of several years unchanged, leap years included", () => {
    for (let time = Date.UTC(2024, 0, 1, 8, 15); time < Date.UTC(2031, 0, 1); time += 86_400_000) {
      const iso = new Date(time).toISOString();
      expect(fromMoment(toMoment(iso))).toBe(iso);
    }
  });
  it("refuses a day that does not exist", () => {
    expect(fromMoment({ year: 1405, month: 12, day: 30, time: "10:00" })).toBeNull();
    expect(fromMoment({ year: 1405, month: 8, day: 31, time: "10:00" })).toBeNull();
    expect(fromMoment({ year: 1405, month: 8, day: 1, time: "" })).toBeNull();
  });
});
