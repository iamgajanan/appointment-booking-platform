import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const MAX_REASON_LENGTH = 120;
const MAX_LENGTH_MS = 24 * 60 * 60_000;

/** Blocks part of a day. Existing bookings stay, so the answer says how many overlap. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const start = Date.parse(String(body?.startAt ?? ""));
  const end = Date.parse(String(body?.endAt ?? ""));
  const reason = String(body?.reason ?? "").trim() || null;
  if (Number.isNaN(start) || Number.isNaN(end)) return NextResponse.json({ error: "Choose a valid start and end time" }, { status: 400 });
  if (end <= start) return NextResponse.json({ error: "The end must be after the start" }, { status: 400 });
  if (end - start > MAX_LENGTH_MS) return NextResponse.json({ error: "Block at most one day. For longer, add a holiday" }, { status: 400 });
  if (end <= Date.now()) return NextResponse.json({ error: "Choose a time that has not passed" }, { status: 400 });
  if (reason && reason.length > MAX_REASON_LENGTH) return NextResponse.json({ error: `Keep the reason under ${MAX_REASON_LENGTH} characters` }, { status: 400 });

  const startAt = new Date(start).toISOString();
  const endAt = new Date(end).toISOString();
  const { data: block, error } = await supabase
    .from("business_time_blocks")
    .insert({ business_id: id, start_at: startAt, end_at: endAt, reason })
    .select("id, start_at, end_at, reason")
    .single();
  if (error) return NextResponse.json({ error: "Unable to block this time" }, { status: 500 });

  const { data: affected } = await supabase
    .from("appointments")
    .select("id")
    .eq("business_id", id)
    .in("status", ["pending", "confirmed"])
    .lt("start_at", endAt)
    .gt("end_at", startAt);
  return NextResponse.json({ block, existingBookings: affected?.length ?? 0 }, { status: 201 });
}
