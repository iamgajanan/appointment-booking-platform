import { NextResponse } from "next/server";
import { isMonth } from "@/lib/calendar/dates";
import { loadCalendarMonth } from "@/lib/dashboard/calendar";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!isMonth(month)) return NextResponse.json({ error: "month must be YYYY-MM" }, { status: 400 });

  const { data: business } = await supabase.from("businesses").select("id, timezone").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  try {
    return NextResponse.json(await loadCalendarMonth(supabase, id, month, business.timezone || "UTC"));
  } catch (error) {
    await reportFailure("Load calendar", { error });
    return NextResponse.json({ error: "Unable to load the calendar" }, { status: 503 });
  }
}
