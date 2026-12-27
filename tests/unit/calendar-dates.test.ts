import { expect, it } from "vitest";
import { toLocal } from "@/lib/booking/availability";
import { addDays, addMonths, localToInstant, monthGrid, spanOnDate, weekOf } from "@/lib/calendar/dates";

const INDIA = "Asia/Kolkata";

it("moves by days and months, across years and short months", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
  expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
  expect(addMonths("2027-01-10", -1)).toBe("2026-12-10");
});

it("starts weeks on Monday and covers whole months", () => {
  expect(weekOf("2027-01-03")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  const grid = monthGrid("2027-01-20");
  expect([grid[0], grid.length, grid.includes("2027-01-31")]).toEqual(["2026-12-28", 42, true]);
});

it("reads and writes the business's own time", () => {
  expect(toLocal("2026-12-28T19:00:00Z", INDIA)).toEqual({ date: "2026-12-29", minutes: 30 });
  expect(localToInstant("2026-12-29", 30, INDIA)).toBe(Date.parse("2026-12-28T19:00:00Z"));
  expect(localToInstant("", 30, INDIA)).toBeNull();
  // Clocks skip 01:30 on this day in London.
  expect(localToInstant("2027-03-28", 90, "Europe/London")).toBeNull();
});

it("splits a booking that runs past midnight", () => {
  const late = { start_at: "2026-12-28T18:00:00Z", end_at: "2026-12-28T19:00:00Z" };
  expect(spanOnDate(late, "2026-12-28", INDIA)).toEqual({ from: 1410, to: 1440 });
  expect(spanOnDate(late, "2026-12-29", INDIA)).toEqual({ from: 0, to: 30 });
  expect(spanOnDate(late, "2026-12-30", INDIA)).toBeNull();
  // Ends exactly at midnight: nothing on the next day.
  expect(spanOnDate({ start_at: "2026-12-28T18:00:00Z", end_at: "2026-12-28T18:30:00Z" }, "2026-12-29", INDIA)).toBeNull();
});
