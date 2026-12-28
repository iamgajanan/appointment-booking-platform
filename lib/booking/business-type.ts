/** The kinds of business the WhatsApp assistant knows how to book for. Stored as the business's category. */
export const BUSINESS_TYPES = ["Clinic", "Dental clinic", "Hospital", "Salon", "Real estate", "Other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

/** Recognises categories typed by hand, such as "Salons" or "Hair studio". The first match wins. */
const PATTERNS: [BusinessType, RegExp][] = [
  ["Dental clinic", /dent(al|ist)|orthodont|teeth|tooth/i],
  ["Hospital", /hospital/i],
  ["Clinic", /clinic|doctor|medical|physio|health/i],
  ["Real estate", /real\s*estate|propert|realt/i],
  ["Salon", /salon|saloon|\bspa\b|hair|beauty|barber|parlou?r/i],
];

export function getBusinessType(category: string | null | undefined): BusinessType {
  return PATTERNS.find(([, pattern]) => pattern.test(category ?? ""))?.[0] ?? "Other";
}

export function describeCategory(category: string | null | undefined) {
  return category && category !== "Other" ? category : "Service business";
}

const HEALTH = new Set<BusinessType>(["Clinic", "Dental clinic", "Hospital"]);

/** Patients describe a problem in their own words. Everywhere else, customers pick one of the services, if there are any. */
export function mustPickService(type: BusinessType) {
  return !HEALTH.has(type);
}

const GUIDES: Record<BusinessType, string> = {
  Clinic: "Ask what the visit is for, such as a fever or a check-up, and note it in the patient's own words. Book only health visits, not things like haircuts or property viewings.",
  "Dental clinic": "Ask what the visit is for, such as a toothache or a cleaning, and note it in the patient's own words. Book only visits about teeth, gums or the mouth. For other health problems, say this is a dental clinic and suggest they see a doctor.",
  Hospital: "Ask which problem or department the visit is for, such as a fever or orthopaedics, and note it in the patient's own words. Book only health visits, not things like haircuts or property viewings.",
  Salon: "Ask which hair, beauty or spa service they want, such as a haircut or a hair spa. Never book a health problem such as a headache or a toothache: say this is a salon and suggest they see a doctor.",
  "Real estate": "Ask whether they want a property visit or a consultation, and which property or area. Book only visits and meetings about property.",
  Other: "Ask which service they want. Book only what this kind of business would do, and politely say no to anything else.",
};

/** A starting point for a new business, or one that changed type. */
export const COMMON_SERVICES: Record<BusinessType, { name: string; durationMinutes: number }[]> = {
  Clinic: [{ name: "Consultation", durationMinutes: 30 }, { name: "Follow-up visit", durationMinutes: 15 }],
  "Dental clinic": [{ name: "Dental check-up", durationMinutes: 30 }, { name: "Teeth cleaning", durationMinutes: 45 }],
  Hospital: [{ name: "Consultation", durationMinutes: 30 }, { name: "Health check-up", durationMinutes: 60 }],
  Salon: [{ name: "Haircut", durationMinutes: 30 }, { name: "Hair spa", durationMinutes: 60 }, { name: "Hair colour", durationMinutes: 120 }, { name: "Facial", durationMinutes: 60 }],
  "Real estate": [{ name: "Property visit", durationMinutes: 60 }, { name: "Consultation", durationMinutes: 30 }],
  Other: [],
};

/** Says the type outright: the business's name or older messages in the chat may suggest another one. */
export function getBookingGuide(type: BusinessType, hasServices: boolean, category?: string | null) {
  const kind = type === "Other" ? describeCategory(category) : type;
  return `This is now: ${kind}. That is certain, even if its name or earlier messages in this chat suggest another kind of business. Ignore anything offered or agreed earlier that does not fit it. ${GUIDES[type]}${hasServices && mustPickService(type) ? " It must be one of the services listed below: offer those, and send the exact service name as the reason, adding details after a dash if useful." : ""}`;
}

const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/** The service a reason names: "Haircut", or "Haircut - short layers". Prefers the longest name, so "Hair spa deluxe" is not taken for "Hair spa". */
export function matchService<T extends { name: string }>(reason: string, services: T[]) {
  const wanted = words(reason);
  return services
    .filter((service) => { const name = words(service.name); return name && (wanted === name || wanted.startsWith(`${name} `)); })
    .sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}
