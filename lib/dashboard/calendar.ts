import { localDayBounds } from "@/lib/booking/availability";
import { addDays } from "@/lib/calendar/dates";
import { loadAppointments, type OwnerAppointment } from "@/lib/dashboard/appointments";
import type { createClient } from "@/lib/supabase/server";

export type TimeBlock = { id: string; staff_id: string | null; start_at: string; end_at: string; reason: string | null };
export type CalendarMonth = { month: string; appointments: OwnerAppointment[]; blocks: TimeBlock[] };

/** Everything booked or blocked in a month (YYYY-MM), plus a week either side so that weeks and month grids are complete. */
export async function loadCalendarMonth(supabase: Awaited<ReturnType<typeof createClient>>, businessId: string, month: string, timezone: string): Promise<CalendarMonth> {
  const { from } = localDayBounds(addDays(`${month}-01`, -7), timezone);
  const { to } = localDayBounds(addDays(`${month}-01`, 45), timezone);
  const [appointments, blocks] = await Promise.all([
    loadAppointments(supabase, businessId, from, to),
    supabase.from("business_time_blocks").select("id, staff_id, start_at, end_at, reason").eq("business_id", businessId).gte("start_at", from).lt("start_at", to),
  ]);
  if (blocks.error) throw new Error("Unable to load blocked time");
  return { month, appointments: appointments.filter((item) => item.status !== "cancelled"), blocks: blocks.data };
}
