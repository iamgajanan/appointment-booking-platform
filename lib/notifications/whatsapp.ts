import { formatDateTime } from "@/lib/format";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { mayMessage, UPDATES_REQUEST } from "@/lib/whatsapp/contacts";
import { EvolutionError, getWhatsAppStatus, isEvolutionConfigured, sendWhatsAppText } from "@/lib/whatsapp/evolution";
import { toWhatsAppNumber } from "@/lib/whatsapp/phone";

/** Columns every caller loads from `businesses`. */
export type WhatsAppBusiness = { id: string; name: string; timezone?: string | null; whatsapp_enabled?: boolean | null; whatsapp_instance?: string | null };

type Notice = {
  business: WhatsAppBusiness;
  customerName: string;
  customerPhone?: string | null;
  /** The service, or the customer's own reason. */
  serviceName?: string | null;
  startAt: string;
  status: string;
  /** Given for messages that a visitor can trigger, so nobody's phone can be flooded. */
  request?: Request;
};

/** What happened to the appointment. WhatsApp and SMS use the same words. */
export const INTROS: Record<string, string> = {
  confirmed: "is confirmed",
  rescheduled: "has been moved to a new time",
  updated: "has been updated",
  cancelled: "has been cancelled",
  delayed: "is a little later than planned",
  asking: "needs a new time. We are holding the time below for you",
  late: "will start a little late. Please come at the time below",
  reminder: "is coming up",
  "in-an-hour": "is in about 1 hour",
  soon: "starts soon",
};

/** One line of plain text, without WhatsApp's formatting marks. */
export const plain = (value: string) => value.replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
/** Anyone can type any name on the booking page, so greet only with something that looks like one, never a link. */
export function greetingName(value: string) {
  const name = plain(value);
  return name.length <= 60 && /^(?:[\p{L}\p{M}\s'’-]|\.(?=\s|$))+$/u.test(name) ? name : null;
}

/** When and what, one per line, the same on WhatsApp and by SMS. */
export function describeDetails({ business, serviceName, startAt, status }: Pick<Notice, "business" | "serviceName" | "startAt" | "status">) {
  return [
    `${status === "cancelled" ? "It was for" : "When"}: ${formatDateTime(startAt, business.timezone || "Asia/Kolkata")}`,
    ...(serviceName ? [`What: ${plain(serviceName)}`] : []),
  ];
}

export function describeNotice({ business, customerName, serviceName, startAt, status }: Omit<Notice, "customerPhone" | "request">) {
  const name = greetingName(customerName);
  return [
    `Hi${name ? ` ${name}` : ""},`,
    "",
    `Your appointment at *${plain(business.name)}* ${INTROS[status]}.`,
    "",
    ...describeDetails({ business, serviceName, startAt, status }),
    "",
    status === "cancelled" ? "Reply here to book another time." : status === "asking" ? "Reply YES to keep it, or tell us another time." : "To change or cancel it, reply here.",
    "Reply STOP for no more updates.",
  ].join("\n");
}

function possibleTarget(business: WhatsAppBusiness, phone: string | null | undefined) {
  const number = toWhatsAppNumber(phone, business.timezone || "Asia/Kolkata");
  return business.whatsapp_enabled && business.whatsapp_instance && number && isEvolutionConfigured() ? { instance: business.whatsapp_instance, number } : null;
}

/**
 * Where to send this customer's messages, or null when we may not. People must have written to the business
 * first: WhatsApp blocks numbers that message strangers, and a number typed on the website may be someone else's.
 */
export async function findWhatsAppTarget(business: WhatsAppBusiness, phone: string | null | undefined) {
  const target = possibleTarget(business, phone);
  if (!target) return null;
  try {
    return (await mayMessage(createAdminClient(), business.id, target.number)) ? target : null;
  } catch (error) {
    await reportFailure("Check WhatsApp contact", { error });
    return null;
  }
}

/** A link that opens a chat with the business, for a customer who has not written to it yet. Never throws. */
export async function getUpdatesLink(business: WhatsAppBusiness, phone: string | null | undefined) {
  const target = possibleTarget(business, phone);
  if (!target) return null;
  try {
    if (await mayMessage(createAdminClient(), business.id, target.number)) return null;
    const status = await getWhatsAppStatus(target.instance, 4_000);
    return status.state === "connected" && status.number ? `https://wa.me/${status.number.slice(1)}?text=${encodeURIComponent(UPDATES_REQUEST)}` : null;
  } catch (error) {
    await reportFailure("Make WhatsApp updates link", { error });
    return null;
  }
}

/** Messages the customer from the business's own number. `retry` says whether trying again later could work. Never throws. */
export async function sendAppointmentWhatsApp({ customerPhone, request, ...notice }: Notice): Promise<{ sent: boolean; retry: boolean }> {
  if (!Object.hasOwn(INTROS, notice.status) || Date.parse(notice.startAt) <= Date.now()) return { sent: false, retry: false };
  const target = await findWhatsAppTarget(notice.business, customerPhone);
  if (!target) return { sent: false, retry: false };

  try {
    if (request && !(await checkRateLimit(request, RATE_LIMITS.whatsAppNotice, `${target.instance}:${target.number}`)).allowed) return { sent: false, retry: false };
    return { sent: await sendWhatsAppText(target.instance, target.number, describeNotice(notice)), retry: false };
  } catch (error) {
    // 404: the owner has not linked a number yet, or unlinked it. That is their choice, not a fault.
    if (!(error instanceof EvolutionError && error.status === 404)) await reportFailure("Send WhatsApp notification", { error });
    // After a timeout the message may still arrive, so sending it again could repeat it.
    return { sent: false, retry: !(error instanceof Error && error.name === "TimeoutError") };
  }
}
