import { formatDateTime } from "@/lib/format";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { isSmsConfigured, sendSms } from "@/lib/notifications/sms";
import { greetingName, plain, sendAppointmentWhatsApp, findWhatsAppTarget, type WhatsAppBusiness } from "@/lib/notifications/whatsapp";
import type { createAdminClient } from "@/lib/supabase/admin";
import { toWhatsAppNumber } from "@/lib/whatsapp/phone";

export const HOUR_REMINDER = "hour_before_reminder";
const SMS_LOG = "hour_before_sms";
const HOUR = 3_600_000;
/** Indian mobile plans block a SIM that sends more than about 100 texts a day. */
const MAX_SMS_PER_DAY = 90;

type Appointment = { id: string; customer_name: string; customer_phone: string | null; reason: string | null; start_at: string; created_at: string };

/** Sent an hour before. People who booked later than that have only just had their confirmation. */
export function isHourReminderDue(appointment: Pick<Appointment, "start_at" | "created_at">, now = Date.now()) {
  const start = Date.parse(appointment.start_at);
  return start > now && start - now <= HOUR && Date.parse(appointment.created_at) <= start - HOUR;
}

/** Texts cost money abroad, so only Indian numbers get them. */
function smsNumber(phone: string | null, timezone: string) {
  const number = toWhatsAppNumber(phone, timezone);
  return isSmsConfigured() && number && /^91[6-9]\d{9}$/.test(number) ? number : null;
}

export function describeSms(business: WhatsAppBusiness, customerName: string, startAt: string) {
  const name = greetingName(customerName);
  const when = formatDateTime(startAt, business.timezone || "Asia/Kolkata").replace(/\s/g, " ");
  return `Hi${name ? ` ${name}` : ""}, reminder: your appointment at ${plain(business.name)} is on ${when}.`;
}

/** Reminds one customer on WhatsApp and by SMS, once. */
export async function sendHourReminder(supabase: ReturnType<typeof createAdminClient>, business: WhatsAppBusiness, appointment: Appointment, serviceName: string | null) {
  const sms = smsNumber(appointment.customer_phone, business.timezone || "Asia/Kolkata");
  if (!sms && !(await findWhatsAppTarget(business, appointment.customer_phone))) return false;

  // The unique claim stops two runs from both sending.
  const { data: claim } = await supabase.from("notification_logs").insert({ appointment_id: appointment.id, notification_type: HOUR_REMINDER }).select("id").maybeSingle();
  if (!claim) return false;

  const [whatsApp, texted] = await Promise.all([
    sendAppointmentWhatsApp({
      business, customerName: appointment.customer_name, customerPhone: appointment.customer_phone, serviceName, startAt: appointment.start_at,
      status: Date.parse(appointment.start_at) - Date.now() > HOUR * 0.75 ? "in-an-hour" : "soon",
    }),
    sms ? sendLimitedSms(supabase, appointment.id, sms, describeSms(business, appointment.customer_name, appointment.start_at)) : false,
  ]);
  if (whatsApp.sent || texted) return true;
  if (whatsApp.retry || sms) await supabase.from("notification_logs").delete().eq("id", claim.id);
  return false;
}

async function sendLimitedSms(supabase: ReturnType<typeof createAdminClient>, appointmentId: string, number: string, text: string) {
  const { data, error } = await supabase.from("notification_logs").select("id").eq("notification_type", SMS_LOG).gte("sent_at", new Date(Date.now() - 24 * HOUR).toISOString()).limit(MAX_SMS_PER_DAY);
  if (error || data.length >= MAX_SMS_PER_DAY) {
    await reportFailure("Send SMS", { code: error?.code ?? "daily-limit" });
    return false;
  }
  if (!(await sendSms(number, text))) return false;
  await supabase.from("notification_logs").insert({ appointment_id: appointmentId, notification_type: SMS_LOG });
  return true;
}
