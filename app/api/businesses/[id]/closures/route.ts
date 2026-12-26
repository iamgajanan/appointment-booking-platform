import { NextResponse } from "next/server";
import { isCalendarDate, localDayBounds, todayIn, zonedTimeToUtc } from "@/lib/booking/availability";
import { createClient } from "@/lib/supabase/server";

const MAX_REASON_LENGTH = 120;
const MAX_CLOSURES = 200;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase.from("businesses").select("id, timezone").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const startsOn = String(body?.startsOn ?? "");
  const endsOn = String(body?.endsOn || startsOn);
  const reason = String(body?.reason ?? "").trim() || null;
  const timezone = business.timezone || "UTC";

  if (!isCalendarDate(startsOn) || !isCalendarDate(endsOn)) return NextResponse.json({ error: "Choose a valid date" }, { status: 400 });
  if (endsOn < startsOn) return NextResponse.json({ error: "The last day must not be before the first day" }, { status: 400 });
  if (endsOn < todayIn(timezone)) return NextResponse.json({ error: "Choose a date that has not passed" }, { status: 400 });
  if (reason && reason.length > MAX_REASON_LENGTH) return NextResponse.json({ error: `Keep the reason under ${MAX_REASON_LENGTH} characters` }, { status: 400 });

  const { data: existing, error: existingError } = await supabase.from("business_closures").select("id").eq("business_id", id).limit(MAX_CLOSURES);
  if (existingError) return NextResponse.json({ error: "Unable to save the day off" }, { status: 500 });
  if (existing.length >= MAX_CLOSURES) return NextResponse.json({ error: "Remove some old days off before adding more" }, { status: 400 });

  const { data: closure, error } = await supabase
    .from("business_closures")
    .insert({ business_id: id, starts_on: startsOn, ends_on: endsOn, reason })
    .select("id, starts_on, ends_on, reason")
    .single();
  if (error) return NextResponse.json({ error: "Unable to save the day off" }, { status: 500 });

  // Existing bookings stay as they are, so tell the owner how many need attention.
  const from = zonedTimeToUtc(startsOn, 0, timezone) ?? Date.parse(localDayBounds(startsOn, timezone).from);
  const to = zonedTimeToUtc(endsOn, 24 * 60, timezone) ?? Date.parse(localDayBounds(endsOn, timezone).to);
  const { data: affected } = await supabase
    .from("appointments")
    .select("id")
    .eq("business_id", id)
    .in("status", ["pending", "confirmed"])
    .gte("start_at", new Date(Math.max(from, Date.now())).toISOString())
    .lt("start_at", new Date(to).toISOString());

  return NextResponse.json({ closure, existingBookings: affected?.length ?? 0 }, { status: 201 });
}
