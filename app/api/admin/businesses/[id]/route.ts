import { NextResponse } from "next/server";
import { isCalendarDate } from "@/lib/booking/availability";
import { MAX_STAFF_NAME_LENGTH } from "@/lib/booking/staff";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { includesWhatsApp, isPlan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";
import { disconnectWhatsApp, isEvolutionConfigured, isManagedInstance, newInstanceName } from "@/lib/whatsapp/evolution";

const MAX_INSTANCE_LENGTH = 100;

type Body = { isActive?: unknown; plan?: unknown; instance?: unknown; profile?: Record<string, unknown>; account?: Record<string, unknown> } | null;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** What to change: `{ isActive }` pauses or resumes, `{ profile }` corrects the details, `{ plan, instance }` sets the plan. */
function parseChanges(body: Body, currentInstance: string | null) {
  if (typeof body?.isActive === "boolean") return { is_active: body.isActive };
  if (body?.profile) {
    const [name, ownerName, category, phone] = [body.profile.name, body.profile.ownerName, body.profile.category, body.profile.phone].map(text);
    if (!name || name.length > 120 || !ownerName || ownerName.length > MAX_STAFF_NAME_LENGTH || category.length > 120 || phone.length > 32) return null;
    return { name, owner_name: ownerName, category: category || null, phone: phone || null };
  }
  if (!isPlan(body?.plan)) return null;
  if (!includesWhatsApp(body.plan)) return { plan: body.plan, whatsapp_enabled: false, whatsapp_instance: null };
  const typed = String(body.instance ?? "").trim();
  if (typed.length > MAX_INSTANCE_LENGTH) return null;
  // Without a typed name, the owner's own connection is kept, or one is reserved for them to connect.
  const own = isManagedInstance(currentInstance) ? currentInstance : newInstanceName();
  return { plan: body.plan, whatsapp_enabled: true, whatsapp_instance: typed || own };
}

/** Paused businesses take no new bookings; nothing is deleted. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await getPlatformAdmin()) || !isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const supabase = createAdminClient();
    const { data: current, error: loadError } = await supabase.from("businesses").select("whatsapp_instance").eq("id", id).maybeSingle();
    if (loadError) throw loadError;
    if (!current) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body: Body = await request.json().catch(() => null);
    if (body?.account) {
      const paidUntil = text(body.account.paidUntil) || null;
      const note = text(body.account.note) || null;
      if ((paidUntil && !isCalendarDate(paidUntil)) || (note && note.length > 1000)) return NextResponse.json({ error: "Enter a valid date, and at most 1,000 characters of notes" }, { status: 400 });
      const { error } = await supabase.from("client_accounts").upsert({ business_id: id, paid_until: paidUntil, note, updated_at: new Date().toISOString() }, { onConflict: "business_id" });
      if (error) throw error;
      return NextResponse.json({ saved: true });
    }
    const changes = parseChanges(body, current.whatsapp_instance);
    if (!changes) return NextResponse.json({ error: body?.profile ? "Enter a business name and the owner's name" : "Invalid request" }, { status: 400 });

    const { data, error } = await supabase
      .from("businesses")
      .update(changes)
      .eq("id", id)
      .select("id, is_active")
      .maybeSingle();
    if (error?.code === "23505") return NextResponse.json({ error: "Another business already uses this instance" }, { status: 409 });
    if (error) throw error;
    // An owner's connection that is no longer used must not keep reading their messages.
    const old = current.whatsapp_instance;
    if (isManagedInstance(old) && "whatsapp_instance" in changes && changes.whatsapp_instance !== old && isEvolutionConfigured()) {
      await disconnectWhatsApp(old).catch((failure) => reportFailure("Remove old WhatsApp connection", { error: failure }));
    }
    return data ? NextResponse.json({ business: data }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    await reportFailure("Update business", { error });
    return NextResponse.json({ error: "Unable to update the business" }, { status: 500 });
  }
}
