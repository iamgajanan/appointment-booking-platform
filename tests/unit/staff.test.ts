import { describe, expect, it } from "vitest";
import { splitStaff } from "@/lib/booking/staff";

const staff = [{ name: "Dr Asha Rao" }, { name: "Dr Asha" }, { name: "Ravi Shah" }, { name: "Neha Shah" }];

describe("splitStaff", () => {
  it.each([
    ["Toothache with Dr Asha Rao", "Toothache", ["Dr Asha Rao"]],
    ["Toothache with doctor asha", "Toothache", ["Dr Asha"]],
    ["Haircut - short, with Ravi", "Haircut - short", ["Ravi Shah"]],
    ["Cleaning with Shah", "Cleaning", ["Ravi Shah", "Neha Shah"]],
    ["Fever with cough with Neha Shah in the morning", "Fever with cough", ["Neha Shah"]],
    ["Fever with cough", "Fever with cough", []],
    ["Consultation with doctor", "Consultation with doctor", []],
    ["Herewith Ravi", "Herewith Ravi", []],
    ["with Ravi", "", ["Ravi Shah"]],
  ])("reads %j", (text, reason, names) => {
    const result = splitStaff(text, staff);
    expect({ reason: result.reason, names: result.found.map((member) => member.name) }).toEqual({ reason, names });
  });
});
