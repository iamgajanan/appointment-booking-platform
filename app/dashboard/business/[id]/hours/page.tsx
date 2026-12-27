import { PageHeader } from "@/components/dashboard/ui";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import BookingRules from "./booking-rules";
import ClosuresSection from "./closures-section";
import WeeklyHours from "./weekly-hours";

export default async function HoursPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const [hours, closures, settings] = await Promise.all([
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", id).order("start_time"),
    supabase.from("business_closures").select("id, starts_on, ends_on, reason").eq("business_id", id).order("starts_on"),
    supabase.from("business_booking_settings").select("appointment_duration_minutes, slot_interval_minutes, buffer_minutes, advance_booking_days, cancellation_notice_hours").eq("business_id", id).maybeSingle(),
  ]);
  if (hours.error || closures.error || settings.error) throw new Error("Unable to load opening hours");

  return (
    <>
      <PageHeader title="Hours and holidays" description={`When customers can book. Times are in ${business.timezone}.`} />
      <div className="grid gap-5">
        <WeeklyHours businessId={id} initialHours={hours.data} />
        <ClosuresSection businessId={id} initialClosures={closures.data} />
        <BookingRules businessId={id} initialSettings={settings.data} />
      </div>
    </>
  );
}
