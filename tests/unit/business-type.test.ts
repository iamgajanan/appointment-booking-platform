import { describe, expect, it } from "vitest";
import { getBookingGuide, getBusinessType, matchService } from "@/lib/booking/business-type";

it.each([
  ["Salons", "Salon"], ["Hair Spa", "Salon"], ["Dental clinic", "Dental clinic"], ["Dentist", "Dental clinic"], ["Clinic Service", "Clinic"],
  ["Hospital", "Hospital"], ["Property dealer", "Real estate"], ["Yoga studio", "Other"], ["Spanish classes", "Other"], ["Other", "Other"], [null, "Other"],
])("recognises %s", (category, type) => expect(getBusinessType(category)).toBe(type));

describe("matchService", () => {
  const services = [{ name: "Hair spa" }, { name: "Hair spa deluxe" }, { name: "Tooth 🦷 issue" }, { name: "🦷" }];
  it("finds the service a reason names", () => {
    expect(matchService("hair SPA", services)?.name).toBe("Hair spa");
    expect(matchService("Hair spa deluxe - long hair", services)?.name).toBe("Hair spa deluxe");
    expect(matchService("tooth issue", services)?.name).toBe("Tooth 🦷 issue");
    for (const reason of ["headache", "hair", "hair spas", "", "🦷"]) expect(matchService(reason, services), reason).toBeNull();
  });
});

it("asks for a listed service only where customers pick one", () => {
  expect(getBookingGuide("Salon", true)).toContain("exact service name");
  expect(getBookingGuide("Salon", false)).not.toContain("exact service name");
  expect(getBookingGuide("Clinic", true)).not.toContain("exact service name");
});
