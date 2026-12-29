/** What a business pays for. Only an admin sets it. The owner's own switches can turn things off, never add more. */
export const PLANS = {
  basic: { name: "Basic", description: "Calendar and booking page, with messages by email and SMS." },
  messages: { name: "Messages", description: "Basic, plus confirmations and reminders on WhatsApp." },
  ai: { name: "AI Agent", description: "Messages, plus an AI receptionist that books on WhatsApp." },
} as const;
/** Shown on the website, in rupees. Every feature listed must exist in the app. */
export const PLAN_OFFERS: Record<keyof typeof PLANS, { monthly: number; yearly: number; note: string; features: string[] }> = {
  basic: { monthly: 499, yearly: 4990, note: "Your bookings in one place", features: ["Booking page with your own link", "Calendar with walk-ins and blocked time", "Unlimited bookings", "Email confirmations and reminders", "Customers cancel and reschedule online"] },
  messages: { monthly: 999, yearly: 9990, note: "Keep customers informed on WhatsApp", features: ["Everything in Basic", "WhatsApp confirmations from your number", "WhatsApp reminder 1 hour before", "Customers stop messages any time"] },
  ai: { monthly: 1999, yearly: 19990, note: "A receptionist that never sleeps", features: ["Everything in Messages", "AI books appointments on WhatsApp", "Moves and cancels bookings in the chat", "Offers only times that are really free", "Knows your services and opening hours"] },
};
export const SETUP_FEE = 1999;

export type Plan = keyof typeof PLANS;
export const PLAN_KEYS = Object.keys(PLANS) as Plan[];

export const isPlan = (value: unknown): value is Plan => typeof value === "string" && Object.hasOwn(PLANS, value);
export const includesWhatsApp = (plan: Plan) => plan !== "basic";
export const includesAi = (plan: Plan) => plan === "ai";
