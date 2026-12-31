import { describe, expect, it } from "vitest";
import { MINUTE, planBreak, planLate } from "@/lib/my-day/plan";

const at = (time: string) => (Number(time.split(":")[0]) * 60 + Number(time.split(":")[1])) * MINUTE;
const text = (value: number) => `${Math.floor(value / 60 / MINUTE)}:${String((value / MINUTE) % 60).padStart(2, "0")}`;
const visits = (...times: string[]) => times.map((time) => ({ id: time, start: at(time), end: at(time) + 30 * MINUTE }));
const base = { bufferMinutes: 0, working: [{ start: at("9:00"), end: at("17:00") }], blocks: [] };
const plan = (options: Partial<Parameters<typeof planBreak>[0]> & { visits: ReturnType<typeof visits> }) => {
  const { moves, overflow } = planBreak({ ...base, breakStart: at("13:00"), breakEnd: at("13:30"), ...options });
  return [...moves.map((move) => `${move.id} to ${text(move.start)}`), ...overflow.map((id) => `${id} out`)];
};

describe("planBreak", () => {
  it("moves only the visits a gap does not absorb", () => {
    expect(plan({ visits: visits("12:30", "13:00", "13:30", "14:30") })).toEqual(["13:00 to 13:30", "13:30 to 14:00"]);
  });
  it("leaves everyone alone when the break is in a gap", () => {
    expect(plan({ visits: visits("12:30", "13:30") })).toEqual([]);
  });
  it("jumps over lunch and blocked time", () => {
    expect(plan({ visits: visits("13:00", "13:30"), working: [{ start: at("9:00"), end: at("14:00") }, { start: at("15:00"), end: at("17:00") }] })).toEqual(["13:00 to 13:30", "13:30 to 15:00"]);
    expect(plan({ visits: visits("13:00"), blocks: [{ start: at("13:45"), end: at("14:15") }] })).toEqual(["13:00 to 14:15"]);
  });
  it("reports visits that no longer fit before closing", () => {
    expect(plan({ visits: visits("16:00", "16:30"), breakStart: at("16:00"), breakEnd: at("16:30") })).toEqual(["16:00 to 16:30", "16:30 out"]);
  });
  it("keeps the usual time between visits, but does not invent one", () => {
    expect(plan({ visits: [{ id: "a", start: at("13:00"), end: at("13:20") }, { id: "b", start: at("13:30"), end: at("13:50") }], bufferMinutes: 10 })).toEqual(["a to 13:30", "b to 14:00"]);
    expect(plan({ visits: visits("13:00", "13:30"), bufferMinutes: 10 })).toEqual(["13:00 to 13:30", "13:30 to 14:00"]);
  });
});

describe("planLate", () => {
  it("passes the delay on until a gap absorbs it, for the next two hours", () => {
    const late = planLate(visits("9:30", "10:00", "10:30", "11:30", "15:00"), 20, at("9:50"));
    expect(late.map((move) => `${move.id} to ${text(move.start)}`)).toEqual(["10:00 to 10:20", "10:30 to 10:50"]);
    expect(planLate(visits("15:00"), 20, at("9:50"))).toEqual([]);
  });
});
