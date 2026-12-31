import { NextResponse } from "next/server";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { findMyDayMember, notFound } from "@/lib/my-day/access";
import { isUuid } from "@/lib/uuid";

const now = () => new Date().toISOString();
/** What each button changes, and the visits it works on. */
const ACTIONS: Record<string, { from: string[]; changes: () => object }> = {
  start: { from: ["pending", "confirmed"], changes: () => ({ status: "confirmed", started_at: now(), awaiting_reply: false }) },
  done: { from: ["pending", "confirmed"], changes: () => ({ status: "completed", finished_at: now(), no_show: false, awaiting_reply: false }) },
  missed: { from: ["pending", "confirmed"], changes: () => ({ status: "completed", finished_at: now(), no_show: true, awaiting_reply: false }) },
  undo: { from: ["confirmed", "completed"], changes: () => ({ status: "confirmed", started_at: null, finished_at: null, no_show: false }) },
  agreed: { from: ["pending", "confirmed"], changes: () => ({ awaiting_reply: false }) },
};

export async function PATCH(request: Request, { params }: { params: Promise<{ staffId: string; visitId: string }> }) {
  try {
    const { staffId, visitId } = await params;
    const access = await findMyDayMember(staffId);
    if (!access || !isUuid(visitId)) return notFound();
    const name = String((await request.json().catch(() => null))?.action ?? "");
    if (!Object.hasOwn(ACTIONS, name)) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    const action = ACTIONS[name];

    const { data, error } = await access.supabase
      .from("appointments")
      .update(action.changes())
      .eq("id", visitId)
      .eq("business_id", access.business.id)
      .eq("staff_id", access.member.id)
      .in("status", action.from)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return data ? NextResponse.json({ updated: true }) : NextResponse.json({ error: "This appointment has just been changed" }, { status: 409 });
  } catch (error) {
    await reportFailure("Update visit in my day", { error });
    return NextResponse.json({ error: "Unable to save. Please try again" }, { status: 500 });
  }
}
