import { NextResponse } from "next/server";
import { findPeriodProblem } from "@/lib/booking/hours";
import { createClient } from "@/lib/supabase/server";

type HourInput = { dayOfWeek: number; startTime: string; endTime: string };

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function isHourInput(value: unknown): value is HourInput {
  const hour = value as HourInput | null;
  return (
    typeof hour === "object" &&
    hour !== null &&
    Number.isInteger(hour.dayOfWeek) &&
    hour.dayOfWeek in DAY_NAMES &&
    typeof hour.startTime === "string" &&
    typeof hour.endTime === "string"
  );
}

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

  if (!Array.isArray(body.hours) || !body.hours.every(isHourInput)) {
    return NextResponse.json({ error: "hours must be a list of days with start and end times" }, { status: 400 });
  }

  const hours = body.hours;
  for (const [dayOfWeek, dayName] of DAY_NAMES.entries()) {
    const problem = findPeriodProblem(hours.filter((hour) => hour.dayOfWeek === dayOfWeek));
    if (problem) return NextResponse.json({ error: `${dayName}: ${problem}.` }, { status: 400 });
  }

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
