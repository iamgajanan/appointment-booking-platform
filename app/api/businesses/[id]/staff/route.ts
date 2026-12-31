import { NextResponse } from "next/server";
import { MAX_STAFF, parseStaff } from "@/lib/booking/staff";
import { createClient } from "@/lib/supabase/server";

/** Adds a doctor, stylist or other person. The first one takes over the bookings that had nobody named. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const parsed = parseStaff(await request.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data: existing, error: listError } = await supabase.from("staff").select("id").eq("business_id", id);
  if (listError) return NextResponse.json({ error: "Unable to add this person" }, { status: 503 });
  if (existing.length >= MAX_STAFF) return NextResponse.json({ error: `You can add at most ${MAX_STAFF} people` }, { status: 409 });

  const { data: staff, error } = await supabase.from("staff").insert({ business_id: id, ...parsed.staff }).select("id, name, role, is_owner, is_active, login_email").single();
  if (error) return NextResponse.json({ error: "Unable to add this person" }, { status: 500 });

  let assigned = 0;
  if (existing.length === 0) {
    const { data } = await supabase
      .from("appointments")
      .update({ staff_id: staff.id })
      .eq("business_id", id)
      .is("staff_id", null)
      .in("status", ["pending", "confirmed"])
      .gt("end_at", new Date().toISOString())
      .select("id");
    assigned = data?.length ?? 0;
  }
  return NextResponse.json({ staff, assigned }, { status: 201 });
}
