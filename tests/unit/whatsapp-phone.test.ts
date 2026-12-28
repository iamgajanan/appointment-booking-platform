import { describe, expect, it } from "vitest";
import { isSamePhone, isWhatsAppNumber, toWhatsAppNumber } from "@/lib/whatsapp/phone";

it.each([
  ["+919876543210", true], ["9876543210", true], ["098765 43210", true], ["+91 98765-43210", true],
  ["876543210", false], ["43210", false], ["", false], [null, false], ["9876543211", false], ["+19876543210", false],
])("compares the saved number %s", (saved, same) => {
  expect(isSamePhone("919876543210", saved)).toBe(same);
});

it("accepts only full international numbers", () => {
  expect(["919876543210", "+919876543210", "98765", "status@broadcast"].map(isWhatsAppNumber)).toEqual([true, false, false, false]);
});

describe("toWhatsAppNumber", () => {
  it("adds India's code only for a business in India", () => {
    for (const phone of ["9975081343", "099750 81343", "+91 99750-81343", "919975081343", "0091 9975081343"]) expect(toWhatsAppNumber(phone, "Asia/Kolkata"), phone).toBe("919975081343");
    expect(toWhatsAppNumber("9975081343", "Europe/London")).toBeNull();
    expect(toWhatsAppNumber("+44 7911 123456", "Asia/Kolkata")).toBe("447911123456");
  });

  it("does not guess when a number is unclear", () => {
    for (const phone of [null, "", "12345", "2025550123", "+123", "02012345678"]) expect(toWhatsAppNumber(phone, "Asia/Kolkata"), String(phone)).toBeNull();
  });
});
