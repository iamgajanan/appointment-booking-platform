import { requireOwnedBusiness } from "@/lib/dashboard/business";
import NotificationsClient from "./notifications-client";

export default async function NotificationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireOwnedBusiness(id);
  const { data, error } = await supabase
    .from("business_notification_settings")
    .select("email_booking_confirmation, email_status_updates, email_reminders, reminder_hours, hour_reminder")
    .eq("business_id", id)
    .maybeSingle();
  if (error) throw new Error("Unable to load email settings");

  return <NotificationsClient businessId={id} ownerEmail={user.email ?? ""} initialSettings={data} />;
}
