import { buildSlots, dayOfWeek, localDayBounds, type Slot } from "@/lib/booking/availability";
import type { createAdminClient } from "@/lib/supabase/admin";

type DaySlots = { slots: Slot[]; closed?: { reason: string | null } };

/** The free start times on a business-local date. Throws if anything fails to load: guessing could offer a taken time. */
export async function loadDaySlots(supabase: ReturnType<typeof createAdminClient>, businessId: string, timezone: string, date: string, serviceId?: string | null): Promise<DaySlots> {
  const day = localDayBounds(date, timezone);
  const [settings, service, hours, appointments, closure, blocks] = await Promise.all([
    supabase.from("business_booking_settings").select("appointment_duration_minutes, slot_interval_minutes, buffer_minutes").eq("business_id", businessId).maybeSingle(),
    serviceId
      ? supabase.from("services").select("id, duration_minutes").eq("id", serviceId).eq("business_id", businessId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", businessId),
    supabase.from("appointments").select("start_at, end_at, status").eq("business_id", businessId).lt("start_at", day.to).gt("end_at", day.from).neq("status", "cancelled"),
    supabase.from("business_closures").select("reason").eq("business_id", businessId).lte("starts_on", date).gte("ends_on", date).limit(1).maybeSingle(),
    supabase.from("business_time_blocks").select("start_at, end_at").eq("business_id", businessId).lt("start_at", day.to).gt("end_at", day.from),
  ]);

  const loadError = settings.error ?? service.error ?? hours.error ?? appointments.error ?? closure.error ?? blocks.error;
  if (loadError) throw loadError;
  if (closure.data) return { slots: [], closed: { reason: closure.data.reason } };

  return {
    slots: buildSlots({
      date,
      timezone,
      periods: (hours.data ?? []).filter((item) => Number(item.day_of_week) === dayOfWeek(date)),
      booked: [...(appointments.data ?? []), ...(blocks.data ?? [])],
      durationMinutes: service.data?.duration_minutes ?? settings.data?.appointment_duration_minutes ?? 30,
      intervalMinutes: settings.data?.slot_interval_minutes ?? 30,
      bufferMinutes: settings.data?.buffer_minutes ?? 0,
    }),
  };
}
