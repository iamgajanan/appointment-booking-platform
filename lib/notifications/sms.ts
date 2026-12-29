import { formatDateTime } from "@/lib/format";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { greetingName, plain, type WhatsAppBusiness } from "@/lib/notifications/whatsapp";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWhatsAppNumber } from "@/lib/whatsapp/phone";

/** Sends through the SMS Gateway app on our own Android phone, so the messages count against that SIM. */
const URL = "https://api.sms-gate.app/3rdparty/v1/message";
/** Indian mobile plans block a SIM that sends more than about 100 texts a day. Counted for all businesses together. */
const MAX_PER_DAY = 90;
const DAY = 86_400_000;

type Sms = {
  business: WhatsAppBusiness;
  customerName: string;
  customerPhone?: string | null;
  startAt: string;
  status: string;
  /** Given for messages that a visitor can trigger, so nobody's phone can be flooded. */
  request?: Request;
};

const TEXTS: Record<string, (business: string, when: string) => string> = {
  confirmed: (business, when) => `your appointment at ${business} is confirmed for ${when}.`,
  rescheduled: (business, when) => `your appointment at ${business} has moved to ${when}.`,
  cancelled: (business, when) => `your appointment at ${business} on ${when} has been cancelled.`,
  reminder: (business, when) => `reminder: your appointment at ${business} is on ${when}.`,
};

export function isSmsConfigured() {
  return Boolean(process.env.SMS_GATE_USERNAME && process.env.SMS_GATE_PASSWORD);
}

/** Texts cost money abroad, so only Indian numbers get them. */
export function smsNumber(phone: string | null | undefined, timezone: string | null | undefined) {
  const number = toWhatsAppNumber(phone, timezone || "Asia/Kolkata");
  return isSmsConfigured() && number && /^91[6-9]\d{9}$/.test(number) ? number : null;
}

export function describeSms({ business, customerName, startAt, status }: Omit<Sms, "customerPhone" | "request">) {
  const name = greetingName(customerName);
  const when = formatDateTime(startAt, business.timezone || "Asia/Kolkata").replace(/\s/g, " ");
  return `Hi${name ? ` ${name}` : ""}, ${TEXTS[status](plain(business.name), when)}`;
}

async function deliverSms(number: string, text: string) {
  const response = await fetch(URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${process.env.SMS_GATE_USERNAME}:${process.env.SMS_GATE_PASSWORD}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ textMessage: { text }, phoneNumbers: [`+${number}`] }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) await reportFailure("Send SMS", { code: response.status });
  return response.ok;
}

/** Texts us, on the number in ADMIN_ALERT_PHONE. Never throws. */
export async function sendAdminSms(text: string) {
  const number = smsNumber(process.env.ADMIN_ALERT_PHONE, "Asia/Kolkata");
  if (!number) return false;
  try {
    return await deliverSms(number, text);
  } catch (error) {
    await reportFailure("Send SMS", { error });
    return false;
  }
}

/** Texts the customer, within the daily limit. Never throws, and never logs the number or the text. */
export async function sendAppointmentSms({ customerPhone, request, ...sms }: Sms) {
  const number = smsNumber(customerPhone, sms.business.timezone);
  if (!number || !Object.hasOwn(TEXTS, sms.status) || Date.parse(sms.startAt) <= Date.now()) return false;

  try {
    if (request && !(await checkRateLimit(request, RATE_LIMITS.smsNotice, number)).allowed) return false;
    const supabase = createAdminClient();
    const { data, error } = await supabase.from("sms_log").select("id").gte("sent_at", new Date(Date.now() - DAY).toISOString()).limit(MAX_PER_DAY);
    if (error) throw error;
    if (data.length >= MAX_PER_DAY) {
      await reportFailure("Send SMS", { code: "daily-limit" });
      return false;
    }

    if (!(await deliverSms(number, describeSms(sms)))) return false;
    await supabase.from("sms_log").insert({ business_id: sms.business.id });
    return true;
  } catch (error) {
    await reportFailure("Send SMS", { error });
    return false;
  }
}
