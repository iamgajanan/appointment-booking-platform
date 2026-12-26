import { describe, expect, it } from "vitest";
import { buildSlots, dayOfWeek, isCalendarDate, localDayBounds, todayIn, zonedTimeToUtc } from "@/lib/booking/availability";

const INDIA = "Asia/Kolkata";
const base = {
  date: "2027-03-10",
  timezone: INDIA,
  periods: [{ start_time: "09:00:00", end_time: "11:00:00" }],
  booked: [],
  durationMinutes: 30,
  intervalMinutes: 30,
  bufferMinutes: 0,
  now: Date.parse("2027-03-01T00:00:00Z"),
};
const labels = (options: Partial<Parameters<typeof buildSlots>[0]>) =>
  buildSlots({ ...base, ...options }).map((slot) => slot.label);

describe("buildSlots", () => {
  it("returns instants for the business's own timezone", () => {
    expect(buildSlots(base)).toEqual([
      { value: "2027-03-10T03:30:00.000Z", label: "9:00 AM" },
      { value: "2027-03-10T04:00:00.000Z", label: "9:30 AM" },
      { value: "2027-03-10T04:30:00.000Z", label: "10:00 AM" },
      { value: "2027-03-10T05:00:00.000Z", label: "10:30 AM" },
    ]);
  });

  it("hides the slot a booking occupies, and only that one", () => {
    const booked = [{ start_at: "2027-03-10T04:00:00+00:00", end_at: "2027-03-10T04:30:00+00:00" }];
    expect(labels({ booked })).toEqual(["9:00 AM", "10:00 AM", "10:30 AM"]);
  });

  it("keeps the buffer free before the next booking", () => {
    const booked = [{ start_at: "2027-03-10T04:30:00Z", end_at: "2027-03-10T05:00:00Z" }];
    expect(labels({ booked, bufferMinutes: 15 })).toEqual(["9:00 AM", "10:30 AM"]);
  });

  it("only offers slots that finish before closing", () => {
    expect(labels({ durationMinutes: 90 })).toEqual(["9:00 AM", "9:30 AM"]);
  });

  it("skips times that have already passed", () => {
    expect(labels({ now: Date.parse("2027-03-10T04:00:00Z") })).toEqual(["10:00 AM", "10:30 AM"]);
  });

  it("supports split working hours", () => {
    const periods = [{ start_time: "09:00", end_time: "09:30" }, { start_time: "12:00", end_time: "13:00" }];
    expect(labels({ periods })).toEqual(["9:00 AM", "12:00 PM", "12:30 PM"]);
  });
});

describe("timezone helpers", () => {
  it("handles daylight saving on both sides of a change", () => {
    const at = (date: string) => new Date(zonedTimeToUtc(date, 9 * 60, "America/New_York")!).toISOString();
    expect(at("2027-03-13")).toBe("2027-03-13T14:00:00.000Z");
    expect(at("2027-03-15")).toBe("2027-03-15T13:00:00.000Z");
  });

  it("returns null for a time that daylight saving skips", () => {
    expect(zonedTimeToUtc("2027-03-14", 2 * 60 + 30, "America/New_York")).toBeNull();
  });

  it("uses the business's date, not the UTC date", () => {
    const now = Date.parse("2027-03-09T20:00:00Z");
    expect(todayIn(INDIA, now)).toBe("2027-03-10");
    expect(todayIn("America/New_York", now)).toBe("2027-03-09");
  });

  it.each([INDIA, "Pacific/Auckland", "America/Los_Angeles", "UTC"])("bounds cover the whole day in %s", (timezone) => {
    const { from, to } = localDayBounds("2027-03-14", timezone);
    expect(Date.parse(from)).toBeLessThanOrEqual(zonedTimeToUtc("2027-03-14", 0, timezone)!);
    expect(Date.parse(to)).toBeGreaterThanOrEqual(zonedTimeToUtc("2027-03-15", 0, timezone)!);
  });

  it("finds the weekday regardless of the server's timezone", () => {
    expect(dayOfWeek("2027-03-14")).toBe(0);
  });

  it.each(["2027-02-30", "2027-13-01", "tomorrow", "2027-1-1", ""])("rejects %j as a date", (value) => {
    expect(isCalendarDate(value)).toBe(false);
  });
});
