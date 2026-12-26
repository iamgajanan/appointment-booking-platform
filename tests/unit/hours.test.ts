import { describe, expect, it } from "vitest";
import { addBreak, findPeriodProblem } from "@/lib/booking/hours";

const period = (startTime: string, endTime: string) => ({ startTime, endTime });

describe("findPeriodProblem", () => {
  it("accepts closed days and days split by a break", () => {
    expect(findPeriodProblem([])).toBeNull();
    expect(findPeriodProblem([period("14:00", "18:00"), period("09:00", "13:00")])).toBeNull();
    expect(findPeriodProblem([period("09:00", "13:00"), period("13:00", "18:00")])).toBeNull();
  });

  it.each([
    ["overlap", [period("09:00", "13:00"), period("12:00", "18:00")]],
    ["after it starts", [period("18:00", "09:00")]],
    ["valid start and end", [period("", "09:00")]],
    ["at most", Array.from({ length: 7 }, (_, i) => period(`0${i}:00`, `0${i}:30`))],
  ])("reports %s", (message, periods) => {
    expect(findPeriodProblem(periods)).toContain(message);
  });
});

describe("addBreak", () => {
  it("adds lunch at 13:00 when it fits", () => {
    expect(addBreak([period("09:00", "18:00")])).toEqual([period("09:00", "13:00"), period("14:00", "18:00")]);
  });

  it("uses the middle of the day otherwise, splitting the longest period", () => {
    expect(addBreak([period("06:00", "07:00"), period("14:00", "20:00")])).toEqual([
      period("06:00", "07:00"), period("14:00", "16:30"), period("17:30", "20:00"),
    ]);
  });

  it("leaves a day alone when there is no room", () => {
    const short = [period("09:00", "10:00")];
    expect(addBreak(short)).toBe(short);
  });
});
