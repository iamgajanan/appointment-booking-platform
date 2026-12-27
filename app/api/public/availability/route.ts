import { NextResponse } from "next/server";
import { buildSlots, dayOfWeek, isCalendarDate, localDayBounds } from "@/lib/booking/availability";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.publicAvailability);
  if (limited) return limited;

  const url = new URL(request.url);
  const slug = url.searchParams.get("slug");
  const date = url.searchParams.get("date");
  const serviceId = url.searchParams.get("serviceId");

  if (!slug || !date) {
    return NextResponse.json({ error: "slug and date are required" }, { status: 400 });
  }
  if (!isCalendarDate(date)) {
    return NextResponse.json({ error: "date must be a valid YYYY-MM-DD date" }, { status: 400 });
  }
  if (serviceId && !isUuid(serviceId)) {
    return NextResponse.json({ error: "Selected service is not available" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, name, timezone, is_active")
    .eq("slug", slug)
    .maybeSingle();

  if (businessError) {
    await reportFailure("Load business for availability", { code: businessError.code });
    return NextResponse.json({ error: "Unable to load availability" }, { status: 503 });
  }
  if (!business) {
    return NextResponse.json({ error: "Business not found" }, { status: 404 });
  }
  if (!business.is_active) {
    return NextResponse.json({ error: "This business is not taking online bookings right now" }, { status: 409 });
  }

  const timezone = business.timezone || "UTC";
  const day = localDayBounds(date, timezone);
  const [settings, service, hours, appointments, closure, blocks] = await Promise.all([
    supabase
      .from("business_booking_settings")
      .select("appointment_duration_minutes, slot_interval_minutes, buffer_minutes")
      .eq("business_id", business.id)
      .maybeSingle(),
    serviceId
      ? supabase
          .from("services")
          .select("id, duration_minutes")
          .eq("id", serviceId)
          .eq("business_id", business.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("business_hours")
      .select("day_of_week, start_time, end_time")
      .eq("business_id", business.id),
    supabase
      .from("appointments")
      .select("start_at, end_at, status")
      .eq("business_id", business.id)
      .lt("start_at", day.to)
      .gt("end_at", day.from)
      .neq("status", "cancelled"),
    supabase
      .from("business_closures")
      .select("reason")
      .eq("business_id", business.id)
      .lte("starts_on", date)
      .gte("ends_on", date)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("business_time_blocks")
      .select("start_at, end_at")
      .eq("business_id", business.id)
      .lt("start_at", day.to)
      .gt("end_at", day.from),
  ]);

  // Guessing after a failed read could offer a time that is already taken.
  const loadError = settings.error ?? service.error ?? hours.error ?? appointments.error ?? closure.error ?? blocks.error;
  if (loadError) {
    await reportFailure("Load availability", { code: loadError.code });
    return NextResponse.json({ error: "Unable to load availability" }, { status: 503 });
  }

  if (closure.data) {
    return NextResponse.json({ business, date, slots: [], closed: { reason: closure.data.reason } });
  }

  const slots = buildSlots({
    date,
    timezone,
    periods: (hours.data ?? []).filter((item) => Number(item.day_of_week) === dayOfWeek(date)),
    booked: [...(appointments.data ?? []), ...(blocks.data ?? [])],
    durationMinutes: service.data?.duration_minutes ?? settings.data?.appointment_duration_minutes ?? 30,
    intervalMinutes: settings.data?.slot_interval_minutes ?? 30,
    bufferMinutes: settings.data?.buffer_minutes ?? 0,
  });

  return NextResponse.json({ business, date, slots });
}
