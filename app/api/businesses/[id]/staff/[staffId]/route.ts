import { NextResponse } from "next/server";
import { parseHours } from "@/lib/booking/hours";
import { parseStaff } from "@/lib/booking/staff";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

type Context = { params: Promise<{ id: string; staffId: string }> };

async function findMember({ params }: Context) {
  const { id, staffId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return { response: NextResponse.json({ error: "Business not found" }, { status: 404 }) };

  const { data: member } = isUuid(staffId) ? await supabase.from("staff").select("id, name, is_owner").eq("id", staffId).eq("business_id", id).maybeSingle() : { data: null };
  if (!member) return { response: NextResponse.json({ error: "Person not found" }, { status: 404 }) };
  return { supabase, id, staffId, member };
}

/** `{ isActive }` shows or hides someone. Otherwise `{ name, role, hours }`, where null hours means the opening hours. */
export async function PATCH(request: Request, context: Context) {
  const found = await findMember(context);
  if (found.response) return found.response;
  const { supabase, id, staffId, member } = found;
  const save = (changes: object) => supabase.from("staff").update(changes).eq("id", staffId).eq("business_id", id).select("id, name, role, is_owner, is_active, login_email").single();

  const body = await request.json().catch(() => null);
  if (typeof body?.isActive === "boolean") {
    const { data, error } = await save({ is_active: body.isActive });
    return error ? NextResponse.json({ error: "Unable to save" }, { status: 500 }) : NextResponse.json({ staff: data });
  }

  const parsed = parseStaff(body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const week = body.hours === null ? { hours: [] } : parseHours(body.hours);
  if ("error" in week) return NextResponse.json({ error: week.error }, { status: 400 });
  if (body.hours !== null && !week.hours.length) return NextResponse.json({ error: "Choose at least one working day, or hide this person" }, { status: 400 });

  if (member.is_owner && parsed.staff.name !== member.name) {
    // The business profile holds this name, and passes it on to the team.
    const { error } = await supabase.from("businesses").update({ owner_name: parsed.staff.name }).eq("id", id);
    if (error) return NextResponse.json({ error: "Unable to save" }, { status: 500 });
  }
  const { data, error } = await save(parsed.staff);
  if (error) return NextResponse.json({ error: "Unable to save" }, { status: 500 });

  // New hours go in before the old ones go, so this person never looks available all day in between.
  const { data: old, error: loadError } = await supabase.from("staff_hours").select("id").eq("staff_id", staffId);
  const { error: insertError } = loadError || !week.hours.length ? { error: loadError } : await supabase.from("staff_hours").insert(
    week.hours.map((hour) => ({ business_id: id, staff_id: staffId, day_of_week: hour.dayOfWeek, start_time: hour.startTime, end_time: hour.endTime })));
  const { error: deleteError } = insertError || !old?.length ? { error: insertError } : await supabase.from("staff_hours").delete().in("id", old.map((row) => row.id));
  if (deleteError) return NextResponse.json({ error: "Unable to save the working hours" }, { status: 500 });
  return NextResponse.json({ staff: data });
}

export async function DELETE(_request: Request, context: Context) {
  const found = await findMember(context);
  if (found.response) return found.response;
  const { supabase, id, staffId, member } = found;
  if (member.is_owner) return NextResponse.json({ error: "The owner can be hidden, but not deleted" }, { status: 409 });

  const { error } = await supabase.from("staff").delete().eq("id", staffId).eq("business_id", id);
  if (error?.code === "23503") return NextResponse.json({ error: "This person has bookings, so their name must stay. Choose Hide instead" }, { status: 409 });
  if (error) return NextResponse.json({ error: "Unable to delete" }, { status: 500 });
  return NextResponse.json({ success: true });
}
