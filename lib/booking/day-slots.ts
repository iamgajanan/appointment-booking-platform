import { buildSlots, dayOfWeek, localDayBounds, type Slot } from "@/lib/booking/availability";
import { type DbPeriod, overlapPeriods } from "@/lib/booking/hours";
import { ownerFirst } from "@/lib/booking/staff";
import type { createAdminClient } from "@/lib/supabase/admin";

/** `staffIds`: who is free at that time, least busy that day first. Empty when the business has no staff. */
export type StaffSlot = Slot & { staffIds: string[] };
type DaySlots = { slots: StaffSlot[]; closed?: { reason: string | null } };
type Options = { serviceId?: string | null; staffId?: string | null; /** The booking being moved, which must not stand in its own way. */ ignoreId?: string; /** Instead of the service's own length. */ durationMinutes?: number };

/**
 * The free start times on a business-local date, with one person or with anyone.
 * Throws if anything fails to load: guessing could offer a taken time.
 */
export async function loadDaySlots(supabase: ReturnType<typeof createAdminClient>, businessId: string, timezone: string, date: string, { serviceId, staffId, ignoreId, durationMinutes }: Options = {}): Promise<DaySlots> {
  const day = localDayBounds(date, timezone);
  const [settings, service, hours, appointments, closure, blocks, staff, staffHours] = await Promise.all([
    supabase.from("business_booking_settings").select("appointment_duration_minutes, slot_interval_minutes, buffer_minutes").eq("business_id", businessId).maybeSingle(),
    serviceId
      ? supabase.from("services").select("id, duration_minutes").eq("id", serviceId).eq("business_id", businessId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", businessId),
    supabase.from("appointments").select("id, staff_id, start_at, end_at, status").eq("business_id", businessId).lt("start_at", day.to).gt("end_at", day.from).neq("status", "cancelled"),
    supabase.from("business_closures").select("reason").eq("business_id", businessId).lte("starts_on", date).gte("ends_on", date).limit(1).maybeSingle(),
    supabase.from("business_time_blocks").select("staff_id, start_at, end_at").eq("business_id", businessId).lt("start_at", day.to).gt("end_at", day.from),
    supabase.from("staff").select("id, is_owner").eq("business_id", businessId).eq("is_active", true).order("created_at"),
    supabase.from("staff_hours").select("staff_id, day_of_week, start_time, end_time").eq("business_id", businessId),
  ]);

  const loadError = settings.error ?? service.error ?? hours.error ?? appointments.error ?? closure.error ?? blocks.error ?? staff.error ?? staffHours.error;
  if (loadError) throw loadError;
  if (closure.data) return { slots: [], closed: { reason: closure.data.reason } };

  const booked = appointments.data!.filter((item) => item.id !== ignoreId);
  const open = hours.data!.filter((item) => Number(item.day_of_week) === dayOfWeek(date));
  const build = (periods: DbPeriod[], busy: { start_at: string; end_at: string }[]) => buildSlots({
    date,
    timezone,
    periods,
    booked: busy,
    durationMinutes: durationMinutes ?? service.data?.duration_minutes ?? settings.data?.appointment_duration_minutes ?? 30,
    intervalMinutes: settings.data?.slot_interval_minutes ?? 30,
    bufferMinutes: settings.data?.buffer_minutes ?? 0,
  });

  if (staff.data!.length === 0) return { slots: staffId ? [] : build(open, [...booked, ...blocks.data!]).map((slot) => ({ ...slot, staffIds: [] })) };

  // A booking or a block without a name keeps everyone busy.
  const concerns = (id: string) => (item: { staff_id: string | null }) => item.staff_id === null || item.staff_id === id;
  const load = (id: string) => booked.filter((item) => item.staff_id === id).length;
  const people = ownerFirst(staff.data!).map(({ id }) => id as string).filter((id) => !staffId || id === staffId).sort((a, b) => load(a) - load(b));

  const byTime = new Map<string, StaffSlot>();
  for (const id of people) {
    const own = staffHours.data!.filter((item) => item.staff_id === id);
    const periods = own.length ? overlapPeriods(open, own.filter((item) => Number(item.day_of_week) === dayOfWeek(date))) : open;
    for (const slot of build(periods, [...booked, ...blocks.data!].filter(concerns(id)))) {
      const known = byTime.get(slot.value);
      if (known) known.staffIds.push(id);
      else byTime.set(slot.value, { ...slot, staffIds: [id] });
    }
  }
  return { slots: [...byTime.values()].sort((a, b) => a.value.localeCompare(b.value)) };
}

/** Who can take this exact time, best first. A single null means the business has no staff. */
export async function findFreeStaff(supabase: ReturnType<typeof createAdminClient>, businessId: string, timezone: string, date: string, start: Date, options: Options): Promise<(string | null)[]> {
  const { slots } = await loadDaySlots(supabase, businessId, timezone, date, options);
  const slot = slots.find((item) => item.value === start.toISOString());
  if (!slot) return [];
  return slot.staffIds.length ? slot.staffIds : [null];
}
