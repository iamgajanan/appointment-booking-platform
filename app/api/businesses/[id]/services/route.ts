import { NextResponse } from "next/server";
import { parseService } from "@/lib/booking/service-input";
import { createClient } from "@/lib/supabase/server";

async function getOwnedBusiness(id: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, business: null };
  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  return { supabase, user, business };
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, business } = await getOwnedBusiness(id);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const parsed = parseService(await request.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error } = await supabase.from("services").insert({ business_id: id, ...parsed.service }).select().single();
  if (error) return NextResponse.json({ error: "Unable to create service" }, { status: 500 });
  return NextResponse.json({ service: data }, { status: 201 });
}
