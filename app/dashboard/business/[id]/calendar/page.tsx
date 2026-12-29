import { headers } from "next/headers";
import { isCalendarDate, todayIn } from "@/lib/booking/availability";
import { loadActiveStaff } from "@/lib/booking/staff";
import { isView } from "@/lib/calendar/views";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { loadCalendarMonth } from "@/lib/dashboard/calendar";
import CalendarClient from "./calendar-client";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; date?: string }> };

export default async function CalendarPage({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, business } = await requireOwnedBusiness(id);
  const timezone = business.timezone || "UTC";
  // Rendered for each request. The browser starts from the same moment.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const date = query.date && isCalendarDate(query.date) ? query.date : todayIn(timezone, now);
  // A week is hard to read on a phone, so phones start with a day.
  const isPhone = /Mobi/i.test((await headers()).get("user-agent") ?? "");
  const view = query.view && isView(query.view) ? query.view : isPhone ? "day" : "week";

  const [month, hours, closures, services, staff, staffHours] = await Promise.all([
    loadCalendarMonth(supabase, id, date.slice(0, 7), timezone),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", id),
    supabase.from("business_closures").select("id, starts_on, ends_on, reason").eq("business_id", id),
    supabase.from("services").select("id, name, duration_minutes").eq("business_id", id).eq("is_active", true).order("created_at"),
    loadActiveStaff(supabase, id),
    supabase.from("staff_hours").select("staff_id, day_of_week, start_time, end_time").eq("business_id", id),
  ]);
  if (hours.error || closures.error || services.error || staffHours.error) throw new Error("Unable to load the calendar");

  return (
    <CalendarClient
      businessId={id}
      timezone={timezone}
      initialNow={now}
      initialView={view}
      initialDate={date}
      initialMonth={month}
      hours={hours.data}
      closures={closures.data}
      services={services.data}
      staff={staff}
      staffHours={staffHours.data}
    />
  );
}
