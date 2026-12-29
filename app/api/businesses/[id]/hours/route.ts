import { NextResponse } from "next/server";
import { parseHours } from "@/lib/booking/hours";
import { createClient } from "@/lib/supabase/server";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase
    .from("businesses")
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  let body: { hours?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parseHours(body.hours);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { hours } = parsed;

  const { error: deleteError } = await supabase.from("business_hours").delete().eq("business_id", id);
  if (deleteError) return NextResponse.json({ error: "Unable to update business hours" }, { status: 500 });

  if (hours.length > 0) {
    const { error: insertError } = await supabase.from("business_hours").insert(
      hours.map((hour) => ({ business_id: id, day_of_week: hour.dayOfWeek, start_time: hour.startTime, end_time: hour.endTime })),
    );
    if (insertError) return NextResponse.json({ error: "Unable to update business hours" }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
