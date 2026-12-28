import { NextResponse } from "next/server";
import { DEFAULT_SETTINGS, SETTINGS_COLUMNS } from "@/lib/notifications/settings";
import { createClient } from "@/lib/supabase/server";

async function getOwnedBusiness(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, business: null };
  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  return { supabase, user, business };
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, business } = await getOwnedBusiness(id);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const { data, error } = await supabase.from("business_notification_settings").select(SETTINGS_COLUMNS).eq("business_id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load notification settings" }, { status: 500 });
  return NextResponse.json({ settings: data ?? DEFAULT_SETTINGS });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, business } = await getOwnedBusiness(id);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

  const input = body as Record<string, unknown>;
  const reminderHours = Number(input.reminder_hours);
  if (!Number.isInteger(reminderHours) || reminderHours < 1 || reminderHours > 72) return NextResponse.json({ error: "reminder_hours must be an integer between 1 and 72" }, { status: 400 });

  // Only what was sent is changed, so an older page cannot reset a newer switch.
  const switches = Object.entries(DEFAULT_SETTINGS).filter(([name, value]) => typeof value === "boolean" && typeof input[name] === "boolean").map(([name]) => [name, input[name]]);
  const settings = { business_id: id, ...Object.fromEntries(switches), reminder_hours: reminderHours, updated_at: new Date().toISOString() };

  const { data, error } = await supabase.from("business_notification_settings").upsert(settings, { onConflict: "business_id" }).select(SETTINGS_COLUMNS).single();
  if (error) return NextResponse.json({ error: "Unable to save notification settings" }, { status: 500 });
  return NextResponse.json({ settings: data });
}
