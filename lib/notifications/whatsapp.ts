import { formatDateTime } from "@/lib/format";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { EvolutionError, isEvolutionConfigured, sendWhatsAppText } from "@/lib/whatsapp/evolution";
import { toWhatsAppNumber } from "@/lib/whatsapp/phone";

/** Columns every caller loads from `businesses`. */
export type WhatsAppBusiness = { name: string; timezone?: string | null; whatsapp_enabled?: boolean | null; whatsapp_instance?: string | null };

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

const INTROS: Record<string, string> = {
  confirmed: "is confirmed",
  rescheduled: "has been moved to a new time",
  cancelled: "has been cancelled",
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

export function describeNotice({ business, customerName, serviceName, startAt, status }: Omit<Notice, "customerPhone" | "request">) {
  const name = greetingName(customerName);
  return [
    `Hi${name ? ` ${name}` : ""},`,
    "",
    `Your appointment at *${plain(business.name)}* ${INTROS[status]}.`,
    "",
    `${status === "cancelled" ? "It was for" : "When"}: ${formatDateTime(startAt, business.timezone || "Asia/Kolkata")}`,
    ...(serviceName ? [`What: ${plain(serviceName)}`] : []),
    "",
    status === "cancelled" ? "Reply here to book another time." : "To change or cancel it, reply here.",
  ].join("\n");
}

/** Where to send this customer's messages, or null when the business or the number can't use WhatsApp. */
export function whatsAppTarget(business: WhatsAppBusiness, phone: string | null | undefined) {
  const number = toWhatsAppNumber(phone, business.timezone || "Asia/Kolkata");
  return business.whatsapp_enabled && business.whatsapp_instance && number && isEvolutionConfigured() ? { instance: business.whatsapp_instance, number } : null;
}

/** Messages the customer from the business's own number. `retry` says whether trying again later could work. Never throws. */
export async function sendAppointmentWhatsApp({ customerPhone, request, ...notice }: Notice): Promise<{ sent: boolean; retry: boolean }> {
  const target = whatsAppTarget(notice.business, customerPhone);
  if (!target || !Object.hasOwn(INTROS, notice.status) || Date.parse(notice.startAt) <= Date.now()) return { sent: false, retry: false };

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
