import { dayOfWeek, localDayBounds, todayIn, toLocal } from "@/lib/booking/availability";
import { loadDaySlots } from "@/lib/booking/day-slots";
import { type DbPeriod, overlapPeriods } from "@/lib/booking/hours";
import { resetReminder } from "@/lib/booking/managed-appointment";
import { describeVisit, ownerFirst } from "@/lib/booking/staff";
import { addDays, fromTimeInput, localToInstant } from "@/lib/calendar/dates";
import type { MyDayMember } from "@/lib/my-day/access";
import { ASK_AFTER_MINUTES, isFree, MINUTE, planBreak, planLate, type Range } from "@/lib/my-day/plan";
import { notifyCustomer } from "@/lib/notifications/customer";
import { loadSettings } from "@/lib/notifications/settings";

const VISIT_COLUMNS = "id, staff_id, service_id, customer_name, customer_phone, customer_email, reason, start_at, end_at, status, started_at, finished_at, no_show, moved_from, awaiting_reply, expected_at";
/** How far ahead to look for another time when a visit no longer fits today. */
const DAYS_AHEAD = 14;

type Row = {
  id: string; staff_id: string | null; service_id: string | null; customer_name: string; customer_phone: string | null; customer_email: string | null; reason: string | null;
  start_at: string; end_at: string; status: string; started_at: string | null; finished_at: string | null; no_show: boolean; moved_from: string | null; awaiting_reply: boolean; expected_at: string | null;
};
export type MyVisit = {
  id: string; name: string; phone: string | null; what: string; start_at: string; end_at: string;
  state: "waiting" | "now" | "done" | "missed";
  startedAt: string | null; finishedAt: string | null; expectedAt: string | null; movedFrom: string | null; awaitingReply: boolean;
};
export type MyDay = { date: string; today: string; visits: MyVisit[]; breaks: { id: string; start_at: string; end_at: string; reason: string | null; own: boolean }[] };

const range = (item: { start_at: string; end_at: string }): Range => ({ start: Date.parse(item.start_at), end: Date.parse(item.end_at) });
const isOpen = (visit: Row) => (visit.status === "pending" || visit.status === "confirmed") && !visit.started_at;
const stateOf = (visit: Row): MyVisit["state"] => (visit.status === "completed" ? (visit.no_show ? "missed" : "done") : visit.started_at ? "now" : "waiting");

/** Everything booked on one day in the business, for all its people. */
async function loadBusinessDay({ supabase, business }: MyDayMember, date: string) {
  const bounds = localDayBounds(date, business.timezone);
  const [visits, blocks, services] = await Promise.all([
    supabase.from("appointments").select(VISIT_COLUMNS).eq("business_id", business.id).neq("status", "cancelled").lt("start_at", bounds.to).gt("end_at", bounds.from).order("start_at"),
    supabase.from("business_time_blocks").select("id, staff_id, start_at, end_at, reason").eq("business_id", business.id).lt("start_at", bounds.to).gt("end_at", bounds.from).order("start_at"),
    supabase.from("services").select("id, name").eq("business_id", business.id),
  ]);
  if (visits.error || blocks.error || services.error) throw new Error("Unable to load the day");
  const names = new Map(services.data.map((service) => [service.id, service.name as string]));
  const onDate = (item: { start_at: string }) => toLocal(item.start_at, business.timezone).date === date;
  return {
    visits: (visits.data as Row[]).filter(onDate),
    blocks: blocks.data,
    what: (visit: Row) => visit.reason ?? names.get(visit.service_id ?? "") ?? "Appointment",
  };
}

export async function loadMyDay(access: MyDayMember, date?: string): Promise<MyDay> {
  const today = todayIn(access.business.timezone);
  const { visits, blocks, what } = await loadBusinessDay(access, date ?? today);
  return {
    date: date ?? today,
    today,
    visits: visits.filter((visit) => visit.staff_id === access.member.id).map((visit) => ({
      id: visit.id, name: visit.customer_name, phone: visit.customer_phone, what: what(visit), start_at: visit.start_at, end_at: visit.end_at, state: stateOf(visit),
      startedAt: visit.started_at, finishedAt: visit.finished_at, expectedAt: visit.expected_at, movedFrom: visit.moved_from, awaitingReply: visit.awaiting_reply,
    })),
    breaks: blocks.filter((block) => !block.staff_id || block.staff_id === access.member.id).map(({ staff_id, ...block }) => ({ ...block, own: staff_id !== null })),
  };
}

export type BreakChange = {
  id: string; name: string; phone: string | null; from: string; to: string | null; end: string | null;
  staffId: string; staffName: string;
  /** The customer is asked to agree, because it moves by more than a little. */
  ask: boolean;
  /** Who else could see them at the time they booked. */
  colleagues: { id: string; name: string }[];
};
export type BreakPlan = { startAt: string; endAt: string; changes: BreakChange[] };

/** What a break would do to the visits already booked. Changes nothing. `give`: visit id to the colleague who takes it. */
export async function planMyBreak(access: MyDayMember, startAt: number, endAt: number, give: Record<string, string>): Promise<BreakPlan> {
  const { supabase, business, member } = access;
  const date = toLocal(startAt, business.timezone).date;
  const [day, settings, staff, hours, staffHours] = await Promise.all([
    loadBusinessDay(access, date),
    supabase.from("business_booking_settings").select("buffer_minutes").eq("business_id", business.id).maybeSingle(),
    supabase.from("staff").select("id, name, is_owner").eq("business_id", business.id).eq("is_active", true).order("created_at"),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", business.id).eq("day_of_week", dayOfWeek(date)),
    supabase.from("staff_hours").select("staff_id, day_of_week, start_time, end_time").eq("business_id", business.id),
  ]);
  if (settings.error || staff.error || hours.error || staffHours.error) throw new Error("Unable to load working hours");

  const working = (id: string): Range[] => {
    const own = staffHours.data.filter((item) => item.staff_id === id);
    const periods: DbPeriod[] = own.length ? overlapPeriods(hours.data, own.filter((item) => item.day_of_week === dayOfWeek(date))) : hours.data;
    return periods.flatMap((period) => {
      const start = localToInstant(date, fromTimeInput(period.start_time), business.timezone);
      const end = localToInstant(date, fromTimeInput(period.end_time), business.timezone);
      return start === null || end === null ? [] : [{ start, end }];
    });
  };
  const blocksOf = (id: string) => day.blocks.filter((block) => !block.staff_id || block.staff_id === id).map(range);
  const mine = day.visits.filter((visit) => visit.staff_id === member.id && isOpen(visit));
  const options = { breakStart: startAt, breakEnd: endAt, bufferMinutes: (settings.data?.buffer_minutes as number | undefined) ?? 0, working: working(member.id), blocks: blocksOf(member.id) };
  const plan = (visits: Row[]) => planBreak({ ...options, visits: visits.map((visit) => ({ id: visit.id, ...range(visit) })) });

  const others = ownerFirst(staff.data).filter((person) => person.id !== member.id);
  const now = Date.now();
  const colleaguesFor = (visit: Row) => others.filter((person) => {
    const busy = [...day.visits.filter((item) => !item.staff_id || item.staff_id === person.id).map(range), ...blocksOf(person.id)];
    return Date.parse(visit.start_at) > now && isFree(range(visit), working(person.id), busy);
  }).map(({ id, name }) => ({ id: id as string, name: name as string }));

  // Everyone the break touches when nobody helps out, so that each of them can be given away.
  const touched = plan(mine);
  const affected = new Set([...touched.moves.map((move) => move.id), ...touched.overflow]);
  const colleagues = new Map(mine.filter((visit) => affected.has(visit.id)).map((visit) => [visit.id, colleaguesFor(visit)]));
  const taker = (visit: Row) => colleagues.get(visit.id)?.find((person) => person.id === give[visit.id]);
  const final = plan(mine.filter((visit) => !taker(visit)));

  const taken: Range[] = [];
  const changes: BreakChange[] = [];
  for (const visit of mine.filter((item) => affected.has(item.id))) {
    const { start, end } = range(visit);
    const person = taker(visit);
    const move = final.moves.find((item) => item.id === visit.id);
    let to: Range | null = person ? { start, end } : move ?? null;
    if (!person && final.overflow.includes(visit.id)) {
      for (let ahead = 1; ahead <= DAYS_AHEAD && !to; ahead += 1) {
        const { slots } = await loadDaySlots(supabase, business.id, business.timezone, addDays(date, ahead), { staffId: member.id, durationMinutes: (end - start) / MINUTE });
        const slot = slots.map((item) => ({ start: Date.parse(item.value), end: Date.parse(item.value) + end - start })).find((item) => !taken.some((other) => item.start < other.end && item.end > other.start));
        if (slot) taken.push(to = slot);
      }
    } else if (!to) {
      // A colleague took someone earlier, so this one can keep their time.
      to = { start, end };
    }
    changes.push({
      id: visit.id, name: visit.customer_name, phone: visit.customer_phone, from: new Date(start).toISOString(),
      to: to && new Date(to.start).toISOString(), end: to && new Date(to.end).toISOString(),
      staffId: person?.id ?? member.id, staffName: person?.name ?? member.name,
      ask: to !== null && to.start - start > ASK_AFTER_MINUTES * MINUTE, colleagues: colleagues.get(visit.id)!,
    });
  }
  return { startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), changes };
}

/** Tells one customer, and says whether any message went out. */
async function tell(access: MyDayMember, settings: Awaited<ReturnType<typeof loadSettings>>, visit: Row, what: string, staffName: string, startAt: string, endAt: string, status: string, request: Request) {
  const { emailSent, smsSent, whatsAppSent } = await notifyCustomer({
    settings, business: access.business, appointment: { id: visit.id, start_at: startAt, end_at: endAt }, serviceName: describeVisit(what, staffName), status, request,
    customer: { name: visit.customer_name, phone: visit.customer_phone, email: visit.customer_email },
  });
  return emailSent || smsSent || whatsAppSent;
}

/** Saves a break exactly as planned and tells everyone whose visit changed. Returns those we could not reach. */
export async function applyMyBreak(access: MyDayMember, plan: BreakPlan, reason: string, request: Request) {
  const { supabase, business, member } = access;
  const changed = plan.changes.filter((change) => change.to !== change.from || change.staffId !== member.id);
  const { visits, what } = await loadBusinessDay(access, toLocal(plan.startAt, business.timezone).date);
  const { data: id, error } = await supabase.rpc("apply_day_shift", {
    p_staff_id: member.id, p_break_start: plan.startAt, p_break_end: plan.endAt, p_reason: reason,
    p_moves: changed.map((change) => ({ id: change.id, old_start: change.from, staff_id: change.staffId, start_at: change.to, end_at: change.end, ask: change.ask })),
  });
  if (error) return { error };

  const settings = await loadSettings(supabase, business.id);
  const reached = await Promise.all(changed.map(async (change) => {
    const visit = visits.find((item) => item.id === change.id)!;
    if (change.to !== change.from) await resetReminder(supabase, { id: change.id, business_id: business.id, start_at: change.to! });
    const status = change.ask ? "asking" : change.to === change.from ? "updated" : "delayed";
    return tell(access, settings, visit, what(visit), change.staffName, change.to!, change.end!, status, request);
  }));
  return { id: id as string, notReached: changed.filter((_, index) => !reached[index]).map(({ name, phone }) => ({ name, phone })) };
}

/** Tells the customers of the next two hours when to come instead. */
export async function announceDelay(access: MyDayMember, minutes: number, request: Request) {
  const { supabase, business, member } = access;
  const { visits, what } = await loadBusinessDay(access, todayIn(business.timezone));
  const mine = visits.filter((visit) => visit.staff_id === member.id && isOpen(visit));
  const delays = planLate(mine.map((visit) => ({ id: visit.id, ...range(visit) })), minutes, Date.now());
  if (!delays.length) return { told: 0, notReached: [] };

  const settings = await loadSettings(supabase, business.id);
  const results = await Promise.all(delays.map(async (delay) => {
    const visit = mine.find((item) => item.id === delay.id)!;
    const expected = new Date(delay.start).toISOString();
    const { data } = await supabase.from("appointments").update({ expected_at: expected }).eq("id", visit.id).eq("start_at", visit.start_at).in("status", ["pending", "confirmed"]).select("id").maybeSingle();
    if (!data) return null;
    return { visit, reached: await tell(access, settings, visit, what(visit), member.name, expected, new Date(delay.end).toISOString(), "late", request) };
  }));
  const saved = results.filter((result) => result !== null);
  return { told: saved.filter((result) => result.reached).length, notReached: saved.filter((result) => !result.reached).map(({ visit }) => ({ name: visit.customer_name, phone: visit.customer_phone })) };
}
