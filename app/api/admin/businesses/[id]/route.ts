import { NextResponse } from "next/server";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

const MAX_INSTANCE_LENGTH = 100;

/** What to change: `{ isActive }` pauses or resumes, `{ whatsApp: { enabled, instance } }` sets up WhatsApp booking. */
function parseChanges(body: { isActive?: unknown; whatsApp?: { enabled?: unknown; instance?: unknown } } | null) {
  if (typeof body?.isActive === "boolean") return { is_active: body.isActive };
  if (typeof body?.whatsApp?.enabled !== "boolean") return null;
  const instance = String(body.whatsApp.instance ?? "").trim();
  if (instance.length > MAX_INSTANCE_LENGTH || (body.whatsApp.enabled && !instance)) return null;
  return { whatsapp_enabled: body.whatsApp.enabled, whatsapp_instance: instance || null };
}

/** Paused businesses take no new bookings; nothing is deleted. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await getPlatformAdmin()) || !isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const changes = parseChanges(await request.json().catch(() => null));
    if (!changes) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { data, error } = await createAdminClient()
      .from("businesses")
      .update(changes)
      .eq("id", id)
      .select("id, is_active")
      .maybeSingle();
    if (error?.code === "23505") return NextResponse.json({ error: "Another business already uses this instance" }, { status: 409 });
    if (error) throw error;
    return data ? NextResponse.json({ business: data }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    await reportFailure("Update business", { error });
    return NextResponse.json({ error: "Unable to update the business" }, { status: 500 });
  }
}
