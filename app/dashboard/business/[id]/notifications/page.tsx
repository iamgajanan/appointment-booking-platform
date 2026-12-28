import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { DEFAULT_SETTINGS, type NotificationSettings, SETTINGS_COLUMNS } from "@/lib/notifications/settings";
import { isSmsConfigured } from "@/lib/notifications/sms";
import NotificationsClient from "./notifications-client";

export default async function NotificationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, business } = await requireOwnedBusiness(id);
  const { data, error } = await supabase.from("business_notification_settings").select(SETTINGS_COLUMNS).eq("business_id", id).maybeSingle<NotificationSettings>();
  if (error) throw new Error("Unable to load notification settings");

  return <NotificationsClient businessId={id} plan={business.plan} smsReady={isSmsConfigured()} ownerEmail={user.email ?? ""} initialSettings={data ?? DEFAULT_SETTINGS} />;
}
