import { NextResponse } from "next/server";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";

/** Where a new client has got to. Activating one happens by adding their business. */
const STATUSES = ["waiting", "contacted", "declined"];

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!(await getPlatformAdmin()) || !isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const status = (await request.json().catch(() => null))?.status;
    if (!STATUSES.includes(status)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

    const { data, error } = await createAdminClient().from("enquiries").update({ status }).eq("id", id).neq("status", "activated").select("id").maybeSingle();
    if (error) throw error;
    return data ? NextResponse.json({ updated: true }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (error) {
    await reportFailure("Update enquiry", { error });
    return NextResponse.json({ error: "Unable to update the client" }, { status: 500 });
  }
}
