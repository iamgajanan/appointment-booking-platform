import type { SupabaseClient } from "@supabase/supabase-js";
import { reportFailure } from "@/lib/monitoring/report-failure";

/** What the owner chose. The first four say how messages go out, the rest which ones. The names starting with "email" are older than the other channels. */
export type NotificationSettings = {
  send_email: boolean;
  send_sms: boolean;
  send_whatsapp: boolean;
  ai_receptionist: boolean;
  email_booking_confirmation: boolean;
  email_status_updates: boolean;
  email_reminders: boolean;
  hour_reminder: boolean;
  reminder_hours: number;
};

/** SMS is off until asked for: every business shares one SIM. */
export const DEFAULT_SETTINGS: NotificationSettings = {
  send_email: true, send_sms: false, send_whatsapp: true, ai_receptionist: true,
  email_booking_confirmation: true, email_status_updates: true, email_reminders: true, hour_reminder: true, reminder_hours: 24,
};
export const SETTINGS_COLUMNS = "send_email, send_sms, send_whatsapp, ai_receptionist, email_booking_confirmation, email_status_updates, email_reminders, hour_reminder, reminder_hours";

export async function loadSettings(supabase: SupabaseClient, businessId: string): Promise<NotificationSettings> {
  const { data, error } = await supabase.from("business_notification_settings").select(SETTINGS_COLUMNS).eq("business_id", businessId).maybeSingle();
  if (error) await reportFailure("Load notification settings", { code: error.code });
  return (data as NotificationSettings | null) ?? DEFAULT_SETTINGS;
}
