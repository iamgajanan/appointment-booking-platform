import { describeVisit, loadStaffName } from "@/lib/booking/staff";
import { HOUR_REMINDER } from "@/lib/notifications/hour-reminder";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

const DEFAULT_NOTICE_HOURS = 2;
const DEFAULT_REMINDER_HOURS = 24;

/** Loads what a customer may see and change about their own appointment. Returns null if it does not exist. */
export async function loadManagedAppointment(supabase: AdminClient, appointmentId: string) {
  const { data: appointment, error } = await supabase
    .from("appointments")
    .select("id, business_id, service_id, staff_id, customer_name, customer_phone, customer_email, reason, start_at, end_at, status")
    .eq("id", appointmentId)
    .maybeSingle();
  if (error) throw new Error("Unable to load the appointment");
  if (!appointment) return null;

  const [business, settings, service, staffName] = await Promise.all([
    supabase.from("businesses").select("id, owner_id, name, slug, timezone, phone, whatsapp_enabled, whatsapp_instance").eq("id", appointment.business_id).single(),
    supabase.from("business_booking_settings").select("appointment_duration_minutes, cancellation_notice_hours").eq("business_id", appointment.business_id).maybeSingle(),
    appointment.service_id
      ? supabase.from("services").select("name, duration_minutes").eq("id", appointment.service_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    loadStaffName(supabase, appointment.staff_id),
  ]);
  if (business.error || settings.error || service.error) throw new Error("Unable to load the appointment");

  const what = (service.data?.name as string | undefined) ?? (appointment.reason as string | null);
  return {
    appointment,
    business: business.data,
    timezone: (business.data.timezone as string | null) || "UTC",
    what,
    staffName,
    /** With the person's name, when there is one. */
    serviceName: describeVisit(what, staffName),
    durationMinutes: (service.data?.duration_minutes ?? settings.data?.appointment_duration_minutes ?? 30) as number,
    noticeHours: (settings.data?.cancellation_notice_hours ?? DEFAULT_NOTICE_HOURS) as number,
  };
}

/**
 * After a move, the reminder for the old time no longer counts, so a new one may be sent.
 * If the new reminder time has already passed, mark it as sent: the customer has just
 * been told the new time and does not need a second email minutes later.
 */
export async function resetReminder(supabase: AdminClient, appointment: { id: string; business_id: string; start_at: string }) {
  const { data: settings } = await supabase
    .from("business_notification_settings")
    .select("reminder_hours")
    .eq("business_id", appointment.business_id)
    .maybeSingle();
  const reminderHours = settings?.reminder_hours ?? DEFAULT_REMINDER_HOURS;

  await supabase.from("notification_logs").delete().eq("appointment_id", appointment.id);
  const hoursAhead = (Date.parse(appointment.start_at) - Date.now()) / 3_600_000;
  const past = [...(hoursAhead <= reminderHours ? [`${reminderHours}_hour_reminder`] : []), ...(hoursAhead <= 1 ? [HOUR_REMINDER] : [])];
  if (past.length) await supabase.from("notification_logs").insert(past.map((type) => ({ appointment_id: appointment.id, notification_type: type })));
}
