import { expect, it } from "vitest";
import { isSamePhone, isWhatsAppNumber } from "@/lib/whatsapp/phone";

it.each([
  ["+919876543210", true], ["9876543210", true], ["098765 43210", true], ["+91 98765-43210", true],
  ["876543210", false], ["43210", false], ["", false], [null, false], ["9876543211", false], ["+19876543210", false],
])("compares the saved number %s", (saved, same) => {
  expect(isSamePhone("919876543210", saved)).toBe(same);
});

it("accepts only full international numbers", () => {
  expect(["919876543210", "+919876543210", "98765", "status@broadcast"].map(isWhatsAppNumber)).toEqual([true, false, false, false]);
});
