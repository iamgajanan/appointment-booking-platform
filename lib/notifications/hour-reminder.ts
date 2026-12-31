import type { NotificationSettings } from "@/lib/notifications/settings";
import { sendAppointmentSms, smsNumber } from "@/lib/notifications/sms";
import { findWhatsAppTarget, sendAppointmentWhatsApp, type WhatsAppBusiness } from "@/lib/notifications/whatsapp";
import type { createAdminClient } from "@/lib/supabase/admin";

export const HOUR_REMINDER = "hour_before_reminder";
const HOUR = 3_600_000;

type Appointment = { id: string; customer_name: string; customer_phone: string | null; start_at: string; created_at: string; /** Set when they were told to come later. */ expected_at?: string | null };

/** Sent an hour before. People who booked later than that have only just had their confirmation. */
export function isHourReminderDue(appointment: Pick<Appointment, "start_at" | "created_at">, now = Date.now()) {
  const start = Date.parse(appointment.start_at);
  return start > now && start - now <= HOUR && Date.parse(appointment.created_at) <= start - HOUR;
}

/** Reminds one customer on WhatsApp and by SMS, once. */
export async function sendHourReminder(supabase: ReturnType<typeof createAdminClient>, settings: NotificationSettings, business: WhatsAppBusiness, appointment: Appointment, serviceName: string | null) {
  const phone = appointment.customer_phone;
  const bySms = settings.send_sms && smsNumber(phone, business.timezone) !== null;
  const byWhatsApp = settings.send_whatsapp && (await findWhatsAppTarget(business, phone)) !== null;
  if (!bySms && !byWhatsApp) return false;

  // The unique claim stops two runs from both sending.
  const { data: claim } = await supabase.from("notification_logs").insert({ appointment_id: appointment.id, notification_type: HOUR_REMINDER }).select("id").maybeSingle();
  if (!claim) return false;

  const details = { business, customerName: appointment.customer_name, customerPhone: phone, serviceName, startAt: appointment.expected_at ?? appointment.start_at, status: Date.parse(appointment.start_at) - Date.now() > HOUR * 0.75 ? "in-an-hour" : "soon" };
  const [whatsApp, texted] = await Promise.all([
    byWhatsApp ? sendAppointmentWhatsApp(details) : null,
    bySms ? sendAppointmentSms(details) : false,
  ]);
  if (whatsApp?.sent || texted) return true;
  if (whatsApp?.retry || bySms) await supabase.from("notification_logs").delete().eq("id", claim.id);
  return false;
}
