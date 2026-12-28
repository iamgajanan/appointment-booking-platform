/** What a business pays for. Only an admin sets it. The owner's own switches can turn things off, never add more. */
export const PLANS = {
  basic: { name: "Basic", description: "Calendar and booking page, with messages by email and SMS." },
  messages: { name: "Messages", description: "Basic, plus confirmations and reminders on WhatsApp." },
  ai: { name: "AI Agent", description: "Messages, plus an AI receptionist that books on WhatsApp." },
} as const;
export type Plan = keyof typeof PLANS;
export const PLAN_KEYS = Object.keys(PLANS) as Plan[];

export const isPlan = (value: unknown): value is Plan => typeof value === "string" && Object.hasOwn(PLANS, value);
export const includesWhatsApp = (plan: Plan) => plan !== "basic";
export const includesAi = (plan: Plan) => plan === "ai";
