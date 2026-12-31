import { NextResponse } from "next/server";
import { isCalendarDate } from "@/lib/booking/availability";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { findMyDayMember, notFound } from "@/lib/my-day/access";
import { loadMyDay } from "@/lib/my-day/day";

/** One day of one person's queue. The page asks again every half minute. */
export async function GET(request: Request, { params }: { params: Promise<{ staffId: string }> }) {
  try {
    const access = await findMyDayMember((await params).staffId);
    if (!access) return notFound();
    const date = new URL(request.url).searchParams.get("date");
    if (date && !isCalendarDate(date)) return NextResponse.json({ error: "Choose a valid date" }, { status: 400 });
    return NextResponse.json(await loadMyDay(access, date ?? undefined));
  } catch (error) {
    await reportFailure("Load my day", { error });
    return NextResponse.json({ error: "Unable to load the day" }, { status: 503 });
  }
}
