import { NextResponse } from "next/server";
import { toLocal } from "@/lib/booking/availability";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { findMyDayMember, notFound } from "@/lib/my-day/access";
import { applyMyBreak, type BreakPlan, planMyBreak } from "@/lib/my-day/day";
import { MINUTE } from "@/lib/my-day/plan";

const fail = (error: string, status: number, plan?: BreakPlan) => NextResponse.json({ error, ...(plan ? { plan } : {}) }, { status });
/** Two plans are the same when every customer ends up at the same time with the same person. */
const signature = (plan: BreakPlan) => JSON.stringify(plan.changes.map((change) => [change.id, change.from, change.to, change.staffId]));

/**
 * First called with a length, to show what a break would change. Called again with that `plan` to save it.
 * If bookings changed in between, nothing is saved and the new plan comes back to look at.
 */
export async function POST(request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  try {
    const access = await findMyDayMember((await params).staffId);
    if (!access) return notFound();
    const body = await request.json().catch(() => null);

    const minutes = Number(body?.minutes);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) return fail("Choose a break of 5 minutes to 4 hours", 400);
    const now = Date.now();
    const start = body?.startAt ? Date.parse(String(body.startAt)) : Math.floor(now / MINUTE) * MINUTE;
    // Looking at the plan takes a moment, so a break that starts "now" may be a little in the past.
    if (Number.isNaN(start) || start < now - 15 * MINUTE) return fail("Choose a time that has not passed", 400);
    // Round times such as 1:30 are easier to come to than 1:27.
    const end = Math.ceil((start + minutes * MINUTE) / (5 * MINUTE)) * 5 * MINUTE;
    const { timezone } = access.business;
    if (toLocal(start, timezone).date !== toLocal(end, timezone).date) return fail("A break must end on the same day", 400);

    const give = Object.fromEntries(Object.entries((body?.give ?? {}) as Record<string, unknown>).map(([id, person]) => [id, String(person)]));
    const plan = await planMyBreak(access, start, end, give);
    if (!body?.plan) return NextResponse.json({ plan });

    if (JSON.stringify(body.plan) !== signature(plan)) return fail("Bookings have just changed. Check the new times, then confirm again", 409, plan);
    const stuck = plan.changes.find((change) => !change.to);
    if (stuck) return fail(`There is no free time for ${stuck.name} in the next two weeks. Call them first and move or cancel their appointment`, 409, plan);

    const result = await applyMyBreak(access, plan, String(body.reason ?? "").trim().slice(0, 120) || "Break", request);
    if ("error" in result) {
      if (/day has changed|appointments_no_overlapping_active/.test(result.error!.message)) return fail("Bookings have just changed. Check the new times, then confirm again", 409, await planMyBreak(access, start, end, give));
      throw result.error;
    }
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    await reportFailure("Take a break", { error });
    return fail("Unable to save the break. Please try again", 500);
  }
}

/** Ends a break early, or removes one that has not started. Visits that moved keep their new time. */
export async function DELETE(request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  try {
    const access = await findMyDayMember((await params).staffId);
    if (!access) return notFound();
    const now = new Date().toISOString();
    const own = () => ({ business_id: access.business.id, staff_id: access.member.id });
    const { data: current, error } = await access.supabase.from("business_time_blocks").select("id, start_at").match(own()).gt("end_at", now).order("start_at").limit(1).maybeSingle();
    if (error) throw error;
    if (!current) return NextResponse.json({ ended: false });
    const blocks = access.supabase.from("business_time_blocks");
    // Blocks need to end after they start, so one that began this very moment is removed instead.
    const started = Date.parse(current.start_at) < Date.now() - MINUTE;
    const { error: saveError } = started ? await blocks.update({ end_at: now }).eq("id", current.id).match(own()) : await blocks.delete().eq("id", current.id).match(own());
    if (saveError) throw saveError;
    return NextResponse.json({ ended: true });
  } catch (error) {
    await reportFailure("End a break", { error });
    return fail("Unable to end the break. Please try again", 500);
  }
}
