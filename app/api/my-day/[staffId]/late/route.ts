import { NextResponse } from "next/server";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { findMyDayMember, notFound } from "@/lib/my-day/access";
import { announceDelay } from "@/lib/my-day/day";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";

/** Tells waiting customers to come a little later. Bookings keep their time. */
export async function POST(request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  try {
    const access = await findMyDayMember((await params).staffId);
    if (!access) return notFound();
    const minutes = Number((await request.json().catch(() => null))?.minutes);
    if (![10, 20, 30].includes(minutes)) return NextResponse.json({ error: "Choose 10, 20 or 30 minutes" }, { status: 400 });
    if (!(await checkRateLimit(request, RATE_LIMITS.runningLate, access.member.id)).allowed) return NextResponse.json({ error: "Customers were told several times in the last hour. Wait a little before telling them again" }, { status: 429 });
    return NextResponse.json(await announceDelay(access, minutes, request));
  } catch (error) {
    await reportFailure("Announce a delay", { error });
    return NextResponse.json({ error: "Unable to tell customers. Please try again" }, { status: 500 });
  }
}
