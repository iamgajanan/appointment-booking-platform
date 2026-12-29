import { NextResponse } from "next/server";
import { isCalendarDate } from "@/lib/booking/availability";
import { loadDaySlots } from "@/lib/booking/day-slots";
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
  const staffId = url.searchParams.get("staffId");

  if (!slug || !date) {
    return NextResponse.json({ error: "slug and date are required" }, { status: 400 });
  }
  if (!isCalendarDate(date)) {
    return NextResponse.json({ error: "date must be a valid YYYY-MM-DD date" }, { status: 400 });
  }
  if (serviceId && !isUuid(serviceId)) {
    return NextResponse.json({ error: "Selected service is not available" }, { status: 400 });
  }

  if (staffId && !isUuid(staffId)) {
    return NextResponse.json({ error: "This person is not available" }, { status: 400 });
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

  try {
    const { slots, closed } = await loadDaySlots(supabase, business.id, business.timezone || "UTC", date, { serviceId, staffId });
    // Only the times: who is free when is the business's own affair.
    return NextResponse.json({ business, date, slots: slots.map(({ value, label }) => ({ value, label })), closed });
  } catch (error) {
    await reportFailure("Load availability", { error });
    return NextResponse.json({ error: "Unable to load availability" }, { status: 503 });
  }
}
