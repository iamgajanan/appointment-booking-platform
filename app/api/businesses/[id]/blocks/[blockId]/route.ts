import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; blockId: string }> }) {
  const { id, blockId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase.from("businesses").select("id").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const { data, error } = await supabase.from("business_time_blocks").delete().eq("id", blockId).eq("business_id", id).select("id").maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to unblock this time" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Blocked time not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
