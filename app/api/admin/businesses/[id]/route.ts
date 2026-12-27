import { NextResponse } from "next/server";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

/** Pauses or resumes a business. Paused businesses take no new bookings; nothing is deleted. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await getPlatformAdmin()) || !isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

    const body = await request.json().catch(() => null);
    if (typeof body?.isActive !== "boolean") return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { data, error } = await createAdminClient()
      .from("businesses")
      .update({ is_active: body.isActive })
      .eq("id", id)
      .select("id, is_active")
      .maybeSingle();
    if (error) throw error;
    return data ? NextResponse.json({ business: data }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    await reportFailure("Pause or resume business", { error });
    return NextResponse.json({ error: "Unable to update the business" }, { status: 500 });
  }
}
