import { NextResponse } from "next/server";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  connectExistingInstance, createWhatsAppInstance, disconnectWhatsApp, getWhatsAppStatus, isEvolutionConfigured, isManagedInstance, newInstanceName,
} from "@/lib/whatsapp/evolution";
import { isWhatsAppNumber } from "@/lib/whatsapp/phone";

/** Creating a connection waits for WhatsApp to produce the first code. */
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Runs `action` for the owner of a business that has WhatsApp booking turned on. */
async function forOwner({ params }: Params, action: (business: { id: string; instance: string }) => Promise<Response>) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail("Unauthorized", 401);

  const { data: business } = await supabase.from("businesses").select("id, whatsapp_enabled, whatsapp_instance").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return fail("Business not found", 404);
  if (!business.whatsapp_enabled || !business.whatsapp_instance) return fail("WhatsApp booking is not turned on for this business", 403);
  if (!isEvolutionConfigured()) return fail("WhatsApp connections are not set up yet. Please contact Appointly", 503);

  try {
    return await action({ id: business.id, instance: business.whatsapp_instance });
  } catch (error) {
    await reportFailure("Manage WhatsApp connection", { error });
    return fail("WhatsApp is not answering right now. Please try again in a minute", 502);
  }
}

export async function GET(_request: Request, context: Params) {
  return forOwner(context, async ({ instance }) => NextResponse.json(await getWhatsAppStatus(instance)));
}

/** Starts linking a number. Send `phone` to get a code to type instead of only a QR code. */
export async function POST(request: Request, context: Params) {
  return forOwner(context, async ({ id, instance }) => {
    if (!(await checkRateLimit(request, RATE_LIMITS.whatsAppConnect, id)).allowed) return fail("Too many attempts. Please wait ten minutes and try again", 429);
    const body = await request.json().catch(() => null);
    const typed = String(body?.phone ?? "").trim();
    const phone = typed.replace(/[\s()+-]/g, "") || null;
    // Ten digits or fewer without "+" is a local number: WhatsApp needs the country code too.
    if (phone && (!isWhatsAppNumber(phone) || (phone.length <= 10 && !typed.startsWith("+")))) return fail("Enter the full number with country code, such as +91 98765 43210", 400);

    const current = await getWhatsAppStatus(instance);
    if (current.state === "connected") return NextResponse.json(current);
    if (!isManagedInstance(instance)) return NextResponse.json(await connectExistingInstance(instance, phone));

    // A code belongs to one attempt, so start again under a new name instead of reusing a half-finished one.
    const fresh = newInstanceName();
    const status = await createWhatsAppInstance(fresh, phone);
    const { data, error } = await createAdminClient().from("businesses").update({ whatsapp_instance: fresh }).eq("id", id).eq("whatsapp_instance", instance).select("id").maybeSingle();
    if (error || !data) {
      await disconnectWhatsApp(fresh);
      if (error) throw error;
      return fail("Another device is already connecting this business. Reload the page", 409);
    }
    await disconnectWhatsApp(instance).catch((failure) => reportFailure("Remove old WhatsApp connection", { error: failure }));
    return NextResponse.json(status, { status: 201 });
  });
}

export async function DELETE(_request: Request, context: Params) {
  return forOwner(context, async ({ instance }) => {
    await disconnectWhatsApp(instance);
    return NextResponse.json({ state: "disconnected" });
  });
}
