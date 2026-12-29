import { BUSINESS_TYPES } from "@/lib/booking/business-type";
import { isValidEmail, isValidPhone, MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { isPlan, type Plan } from "@/lib/plans";

export type Enquiry = { name: string; businessName: string; email: string; phone: string; city: string; businessType: string; plan: Plan | null };

const MAX_CITY_LENGTH = 60;
const line = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

/** What someone typed in the website form, or what is wrong with it. */
export function parseEnquiry(body: Record<string, unknown> | null): { enquiry: Enquiry; error?: undefined } | { enquiry?: undefined; error: string } {
  const [name, businessName, phone, city, businessType] = [line(body?.name), line(body?.businessName), line(body?.phone), line(body?.city), line(body?.businessType)];
  const email = line(body?.email).toLowerCase();
  if (!name || name.length > MAX_NAME_LENGTH) return { error: "Enter your name" };
  if (!businessName || businessName.length > MAX_NAME_LENGTH) return { error: "Enter your business name" };
  if (!email || !isValidEmail(email)) return { error: "Enter a valid email address" };
  if (!isValidPhone(phone) || phone.replace(/\D/g, "").length < 8) return { error: "Enter a valid phone number" };
  if (!city || city.length > MAX_CITY_LENGTH) return { error: "Enter your city" };
  if (!(BUSINESS_TYPES as readonly string[]).includes(businessType)) return { error: "Choose your type of business" };
  return { enquiry: { name, businessName, email, phone, city, businessType, plan: isPlan(body?.plan) ? body.plan : null } };
}
