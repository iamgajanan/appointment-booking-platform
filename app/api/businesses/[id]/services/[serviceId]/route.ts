import { NextResponse } from "next/server";
import { parseService } from "@/lib/booking/service-input";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string; serviceId: string }> };

async function findService({ params }: Context) {
  const { id, serviceId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return { response: NextResponse.json({ error: "Business not found" }, { status: 404 }) };

  const { data: service } = await supabase.from("services").select("id").eq("id", serviceId).eq("business_id", id).maybeSingle();
  if (!service) return { response: NextResponse.json({ error: "Service not found" }, { status: 404 }) };
  return { supabase, id, serviceId };
}

/** Either `{ isActive }` to show or hide a service, or all of its details. */
export async function PATCH(request: Request, context: Context) {
  const found = await findService(context);
  if (found.response) return found.response;
  const { supabase, id, serviceId } = found;

  const body = await request.json().catch(() => null);
  let changes: Record<string, unknown>;
  if (typeof body?.isActive === "boolean") {
    changes = { is_active: body.isActive };
  } else {
    const parsed = parseService(body);
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
    changes = parsed.service;
  }

  const { data, error } = await supabase
    .from("services")
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", serviceId)
    .eq("business_id", id)
    .select("id, name, description, duration_minutes, price, is_active")
    .single();
  if (error) return NextResponse.json({ error: "Unable to save the service" }, { status: 500 });
  return NextResponse.json({ service: data });
}

export async function DELETE(_request: Request, context: Context) {
  const found = await findService(context);
  if (found.response) return found.response;
  const { supabase, id, serviceId } = found;

  const { error } = await supabase.from("services").delete().eq("id", serviceId).eq("business_id", id);
  if (error) return NextResponse.json({ error: "Unable to delete service" }, { status: 500 });
  return NextResponse.json({ success: true });
}
