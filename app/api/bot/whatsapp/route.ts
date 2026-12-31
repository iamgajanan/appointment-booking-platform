import { NextResponse } from "next/server";
import { isCalendarDate, todayIn, toLocal } from "@/lib/booking/availability";
import { getBookingGuide, getBusinessType, matchService, mustPickService } from "@/lib/booking/business-type";
import { MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { changeForCustomer } from "@/lib/booking/customer-change";
import { loadDaySlots } from "@/lib/booking/day-slots";
import { agreeToNewTime, loadManagedAppointment } from "@/lib/booking/managed-appointment";
import { describeVisit, findStaff, getStaffGuide, loadActiveStaff, loadStaffName, readChoice, type StaffMember } from "@/lib/booking/staff";
import { addDays, formatDay, localToInstant, toTimeInput } from "@/lib/calendar/dates";
import { formatDate, formatTime } from "@/lib/format";
import { includesAi, type Plan } from "@/lib/plans";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { loadSettings } from "@/lib/notifications/settings";
import { sendOwnerChangeEmail } from "@/lib/notifications/email";
import { checkRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUuid } from "@/lib/uuid";
import { describeNotice } from "@/lib/notifications/whatsapp";
import { readCommand, recordContact } from "@/lib/whatsapp/contacts";
import { sendWhatsAppText } from "@/lib/whatsapp/evolution";
import { isBotRequest, recordBotUse } from "@/lib/whatsapp/bot-key";
import { isSamePhone, isWhatsAppNumber } from "@/lib/whatsapp/phone";

const MAX_REASON_LENGTH = 200;
const MAX_UPCOMING = 5;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type AdminClient = ReturnType<typeof createAdminClient>;
type Business = { id: string; owner_id: string; name: string; category: string | null; timezone: string; phone: string | null; address: string | null; is_active: boolean; plan: Plan };
type Service = { id: string; name: string; duration_minutes: number; price: number };
/** `member`: who it should be with. Null when anyone will do, or the business has no staff. */
type Choice = { service: Service | null; staff: StaffMember[]; member: StaffMember | null; named: boolean; reason: string };
type Context = { supabase: AdminClient; business: Business; phone: string; instance: string; body: Record<string, unknown>; request: Request };

/** An answer for the assistant to act on. Refusals are normal answers, so they are not HTTP errors. */
const answer = (body: object) => NextResponse.json({ ok: true, ...body });
const refuse = (message: string, more: object = {}) => NextResponse.json({ ok: false, message, ...more });
/** "16:30" as customers read it. */
const clock = (time: string) => { const hour = Number(time.slice(0, 2)); return `${hour % 12 || 12}${time.slice(2)} ${hour < 12 ? "AM" : "PM"}`; };
const nameList = (people: { name: string }[]) => people.map((person) => person.name).join(", ");
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * The WhatsApp assistant's only way in. The workflow, not the AI, sends which WhatsApp connection
 * and phone number a message came from, so a customer can reach only their own appointments.
 */
export async function POST(request: Request) {
  try {
    const supabase = createAdminClient();
    if (!(await isBotRequest(supabase, request))) return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });

    const body = await request.json().catch(() => null);
    const name = text(body?.action);
    const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name as keyof typeof ACTIONS] : null;
    const instance = text(body?.instance);
    const phone = text(body?.customerPhone);
    if (!action || !instance || !isWhatsAppNumber(phone)) return NextResponse.json({ ok: false, message: "Invalid request" }, { status: 400 });

    const { data: business, error } = await supabase
      .from("businesses")
      .select("id, owner_id, name, category, timezone, phone, address, is_active, plan")
      .eq("whatsapp_instance", instance)
      .eq("whatsapp_enabled", true)
      .maybeSingle();
    if (error) throw error;
    if (!business) return refuse("WhatsApp booking is off for this number", { enabled: false });
    if (!(await checkRateLimit(request, RATE_LIMITS.whatsAppCustomer, `${business.id}:${phone}`)).allowed) return refuse("Too many requests. Ask the customer to try again in a few minutes");

    const context = { supabase, business: { ...business, timezone: business.timezone || "UTC" }, phone, instance, body, request };
    // `enabled: false` tells the workflow to say nothing. STOP and START work on every plan with WhatsApp.
    if (action === describeBusiness && (await handleIncoming(context))) return answer({ enabled: false });
    if (!includesAi(business.plan) || !(await loadSettings(supabase, business.id)).ai_receptionist) return refuse("The AI receptionist is off for this business", { enabled: false });
    return await action(context);
  } catch (error) {
    await reportFailure("Answer WhatsApp assistant", { error });
    return NextResponse.json({ ok: false, message: "Something went wrong. Nothing was changed. Ask the customer to try again later" }, { status: 503 });
  }
}

const ACTIONS = { business: describeBusiness, times: listTimes, book, list: listAppointments, move, cancel };

/** Remembers who wrote. STOP and START are answered here, not by the AI, so they always work. */
async function handleIncoming({ supabase, business, phone, body, instance }: Context) {
  const command = readCommand(text(body.message));
  await recordContact(supabase, business.id, phone, command ? { opted_out_at: command === "stop" ? new Date().toISOString() : null } : {});
  if (!command) return false;

  let reply = `You will get no more updates from *${business.name}* here. Reply START to get them again.`;
  if (command === "start") {
    const [next] = await loadUpcoming({ supabase, business, phone });
    const { data: service } = next?.service_id ? await supabase.from("services").select("name").eq("id", next.service_id).maybeSingle() : { data: null };
    reply = next
      ? describeNotice({ business, customerName: next.customer_name, serviceName: describeVisit(service?.name ?? next.reason, await loadStaffName(supabase, next.staff_id)), startAt: next.start_at, status: "confirmed" })
      : `You will now get appointment updates from *${business.name}* here. Reply STOP to end them.`;
  }
  await sendWhatsAppText(instance, phone, reply).catch((error) => reportFailure("Answer STOP or START", { error }));
  return true;
}

async function describeBusiness({ supabase, business }: Context) {
  const today = todayIn(business.timezone);
  const [services, hours, closures, settings, , staff] = await Promise.all([
    loadServices(supabase, business.id),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", business.id).order("start_time"),
    supabase.from("business_closures").select("starts_on, ends_on").eq("business_id", business.id).gte("ends_on", today).order("starts_on").limit(10),
    supabase.from("business_booking_settings").select("appointment_duration_minutes, advance_booking_days, cancellation_notice_hours").eq("business_id", business.id).maybeSingle(),
    recordBotUse(supabase),
    loadActiveStaff(supabase, business.id),
  ]);
  const error = hours.error ?? closures.error ?? settings.error;
  if (error) throw error;

  const type = getBusinessType(business.category || business.name);
  const week = [1, 2, 3, 4, 5, 6, 0].map((day) => {
    const periods = hours.data!.filter((hour) => hour.day_of_week === day).map((hour) => `${hour.start_time.slice(0, 5)} to ${hour.end_time.slice(0, 5)}`);
    return `${DAYS[day]}: ${periods.join(" and ") || "closed"}`;
  });
  return answer({
    enabled: true,
    businessName: business.name,
    businessType: business.category ?? "",
    bookingGuide: getBookingGuide(type, services.length > 0, business.category) + getStaffGuide(type, staff),
    services: services.map((item) => `${item.name} (${item.duration_minutes} minutes${Number(item.price) > 0 ? `, ₹${Number(item.price).toLocaleString("en-IN")}` : ""})`).join("; "),
    acceptingBookings: business.is_active,
    timezone: business.timezone,
    phone: business.phone ?? "",
    address: business.address ?? "",
    openingHours: week.join("; "),
    closedDates: closures.data!.map((item) => (item.starts_on === item.ends_on ? item.starts_on : `${item.starts_on} to ${item.ends_on}`)).join("; ") || "none",
    appointmentMinutes: settings.data?.appointment_duration_minutes ?? 30,
    bookingDaysAhead: settings.data?.advance_booking_days ?? 30,
    changeNoticeHours: settings.data?.cancellation_notice_hours ?? 2,
  });
}

async function loadServices(supabase: AdminClient, businessId: string): Promise<Service[]> {
  const { data, error } = await supabase.from("services").select("id, name, duration_minutes, price").eq("business_id", businessId).eq("is_active", true).order("created_at");
  if (error) throw error;
  return data;
}

/** The service and person the customer asked for, or a refusal when the business needs a clearer choice. The owner sees everyone who names nobody. */
async function understand({ supabase, business, body }: Context): Promise<Choice & { refusal?: NextResponse }> {
  const [services, staff] = await Promise.all([loadServices(supabase, business.id), loadActiveStaff(supabase, business.id)]);
  // The assistant names the person at the end of the reason: "toothache with Dr Asha".
  const { reason, found, anyone } = readChoice(text(body.reason).slice(0, MAX_REASON_LENGTH), staff);
  const service = matchService(reason, services);
  const member = found.length === 1 ? found[0] : anyone ? null : staff.find((item) => item.is_owner) ?? null;
  const choice = { service, staff, member, named: found.length === 1, reason };
  if (found.length > 1) return { ...choice, refusal: refuseUnclear(found) };
  if (service || !services.length || !mustPickService(getBusinessType(business.category || business.name))) return choice;
  return {
    ...choice,
    refusal: refuse("This business only takes bookings for its own services. Ask the customer to choose one, then send its exact name as the reason, for both times and book. Nothing was booked", { services: services.map((item) => item.name) }),
  };
}

const refuseUnclear = (found: StaffMember[]) => refuse("That name fits more than one person. Ask which one the customer means and send the full name. Nothing was changed", { people: found.map((item) => item.name) });

type TimesOptions = { serviceId: string | null; staff: StaffMember[]; member: StaffMember | null; date: string; ignoreId?: string };

/** Everyone's free times on a date, or why there can be none. */
async function findTimes({ supabase, business }: Context, { serviceId, staff, member, date, ignoreId }: TimesOptions) {
  if (!isCalendarDate(date)) return { problem: "Send the date as YYYY-MM-DD" };
  const today = todayIn(business.timezone);
  if (date < today) return { problem: `That date has passed. Today is ${today}` };
  if (!business.is_active) return { problem: "The business is not taking bookings right now" };

  const { data: settings, error } = await supabase.from("business_booking_settings").select("advance_booking_days").eq("business_id", business.id).maybeSingle();
  if (error) throw error;
  const lastDay = addDays(today, settings?.advance_booking_days ?? 30);
  if (date > lastDay) return { problem: `Bookings are open only until ${lastDay}` };

  const { slots, closed } = await loadDaySlots(supabase, business.id, business.timezone, date, { serviceId, ignoreId });
  const all = slots.map((slot) => ({ ...slot, time: toTimeInput(toLocal(slot.value, business.timezone).minutes) }));
  const day = formatDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (closed || !all.length) return { problem: closed ? `The business is closed on ${day}` : `No free times on ${day}` };
  return {
    day,
    slots: member ? all.filter((slot) => slot.staffIds.includes(member.id)) : all,
    /** Who else is free, and when. */
    others: staff.filter((person) => person.id !== member?.id).map((person) => ({ name: person.name, freeTimes: all.filter((slot) => slot.staffIds.includes(person.id)).map((slot) => slot.time) })),
  };
}

async function listTimes(context: Context) {
  const { service, staff, member, refusal } = await understand(context);
  if (refusal) return refusal;
  const date = text(context.body.date);
  const found = await findTimes(context, { serviceId: service?.id ?? null, staff, member, date });
  if (!found.slots) return refuse(found.problem);
  return answer({
    date, day: found.day, freeTimes: found.slots.map((slot) => slot.time),
    ...(member ? { with: member.name } : {}),
    ...(found.others.length ? { otherPeople: found.others } : {}),
    ...(found.slots.length ? {} : { message: `${member?.name} has no free times on ${found.day}, but others do. Offer them` }),
  });
}

/** The free slot the customer asked for, or a refusal that says when that person is free and who else could take it. */
async function chooseSlot(context: Context, options: TimesOptions & { time: string }) {
  const { member, time, date } = options;
  const found = await findTimes(context, options);
  if (!found.slots) return { refusal: refuse(found.problem) };
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { refusal: refuse("Send the time as HH:MM, 24-hour") };
  const slot = found.slots.find((item) => item.time === time);
  if (slot) return { start: new Date(slot.value), staffIds: member ? [member.id] : slot.staffIds };

  const wanted = localToInstant(date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), context.business.timezone) ?? 0;
  const nearest = [...found.slots].sort((a, b) => Math.abs(Date.parse(a.value) - wanted) - Math.abs(Date.parse(b.value) - wanted)).slice(0, 6).map((item) => item.time).sort();
  const next = found.slots.find((item) => item.time > time);
  const free = found.others.filter((person) => person.freeTimes.includes(time));
  const message = [
    `${clock(time)} on ${found.day} is not free${member ? ` with ${member.name}` : ""}. Nothing was changed.`,
    ...(member ? [next ? `${member.name} is free again from ${clock(next.time)}.` : `${member.name} has no free time after that on this day.`] : []),
    ...(free.length ? [`Free at ${clock(time)}: ${nameList(free)}. Offer both choices.`] : []),
  ].join(" ");
  return { refusal: refuse(message, { nearestFreeTimes: nearest, ...(free.length ? { freeAtThatTime: free.map((person) => person.name) } : {}) }) };
}

async function loadUpcoming({ supabase, business, phone }: Pick<Context, "supabase" | "business" | "phone">) {
  const { data, error } = await supabase
    .from("appointments")
    .select("id, customer_name, customer_phone, service_id, staff_id, reason, start_at, awaiting_reply")
    .eq("business_id", business.id)
    .in("status", ["pending", "confirmed"])
    .gt("start_at", new Date().toISOString())
    .order("start_at")
    .limit(1000);
  if (error) throw error;
  return data.filter((item) => isSamePhone(phone, item.customer_phone));
}

function describeTime(start: string, timezone: string) {
  return { date: formatDate(start, timezone), time: formatTime(start, timezone) };
}

/** What the customer reads after a change: the same text as our WhatsApp notices. */
const say = (business: Business, customerName: string, serviceName: string | null, startAt: string, status: string) => describeNotice({ business, customerName, serviceName, startAt, status });

async function listAppointments(context: Context) {
  const { supabase, business } = context;
  const [upcoming, staff] = await Promise.all([loadUpcoming(context), loadActiveStaff(supabase, business.id)]);
  const names = await Promise.all(upcoming.map((item) => loadStaffName(supabase, item.staff_id)));
  return answer({
    appointments: upcoming.map((item, index) => {
      const { date, minutes } = toLocal(item.start_at, business.timezone);
      return { appointmentId: item.id, name: item.customer_name, reason: item.reason ?? "", ...(names[index] ? { with: names[index] } : {}), ...describeTime(item.start_at, business.timezone), currentDate: date, currentTime: toTimeInput(minutes), ...(item.awaiting_reply ? { waitsForAnswer: `The business moved this appointment to this time and asked the customer whether it suits them. If they say yes, use "move" with this appointmentId, currentDate and currentTime. If not, offer other free times` } : {}) };
    }),
    ...(upcoming.length && staff.length > 1 ? { toChangeThePerson: `Use "move" with the appointmentId, currentDate, currentTime, and the reason "with <full name>". Team: ${nameList(staff)}` } : {}),
  });
}

async function book(context: Context) {
  const { supabase, business, phone, body } = context;
  const name = text(body.name);
  if (!name || name.length > MAX_NAME_LENGTH) return refuse("Ask for the customer's full name first");
  const { service, staff, member, named, reason, refusal: unclear } = await understand(context);
  if (!reason) return refuse("Ask what the appointment is for first");

  const upcoming = await loadUpcoming(context);
  const wanted = localToInstant(text(body.date), Number(text(body.time).slice(0, 2)) * 60 + Number(text(body.time).slice(3, 5)), business.timezone);
  const same = upcoming.find((item) => Date.parse(item.start_at) === wanted);
  if (same) {
    const current = await loadStaffName(supabase, same.staff_id);
    if (named && member?.id !== same.staff_id) return refuse(`This customer already has an appointment at that time${current ? ` with ${current}` : ""}. To change who it is with, use "move" with appointmentId ${same.id}, the same date and time, and the reason "with ${member?.name}"`);
    // The assistant sometimes repeats a request that already worked.
    return answer({ message: "This customer already has this appointment", say: say(business, same.customer_name, describeVisit(same.reason, current), same.start_at, "confirmed") });
  }
  if (upcoming.length >= MAX_UPCOMING) return refuse(`This customer already has ${upcoming.length} upcoming appointments. They must contact the business to book more`);

  if (unclear) return unclear;
  const { start, staffIds, refusal } = await chooseSlot(context, { serviceId: service?.id ?? null, staff, member, date: text(body.date), time: text(body.time) });
  if (!start) return refusal;

  const { data: settings, error: settingsError } = await supabase.from("business_booking_settings").select("appointment_duration_minutes").eq("business_id", business.id).maybeSingle();
  if (settingsError) throw settingsError;
  const startAt = start.toISOString();
  const insertFor = (staffId: string | null) => supabase
    .from("appointments")
    .insert({
      business_id: business.id,
      staff_id: staffId,
      service_id: service?.id ?? null,
      customer_name: name,
      customer_phone: `+${phone}`,
      reason,
      source: "whatsapp",
      start_at: startAt,
      end_at: new Date(start.getTime() + (service?.duration_minutes ?? settings?.appointment_duration_minutes ?? 30) * 60_000).toISOString(),
      status: "confirmed",
    })
    .select("id, staff_id")
    .single();
  // When anyone will do and someone else just took the first person, try the next.
  let { data: appointment, error } = await insertFor(staffIds[0] ?? null);
  for (const staffId of staffIds.slice(1)) {
    if (error?.code !== "23P01") break;
    ({ data: appointment, error } = await insertFor(staffId));
  }
  if (error || !appointment) {
    if (!error) throw new Error("Booking was not returned");
    // Someone else took the time, or the owner closed it, since we checked.
    if (error.code === "23P01" || error.code === "P0001") return refuse("That time was just taken. Nothing was booked. Check the free times again");
    throw error;
  }

  const staffName = staff.find((person) => person.id === appointment.staff_id)?.name ?? null;
  const { data: owner } = await supabase.auth.admin.getUserById(business.owner_id);
  await sendOwnerChangeEmail({ ownerEmail: owner.user?.email, businessName: business.name, customerName: name, customerPhone: `+${phone}`, serviceName: describeVisit(reason, staffName), change: "booked", via: "whatsapp", startAt, timezone: business.timezone });
  return answer({ message: `Booked at ${business.name}${staffName ? ` with ${staffName}` : ""}`, appointmentId: appointment.id, say: say(business, name, describeVisit(service?.name ?? reason, staffName), startAt, "confirmed") });
}

/** The appointment to change, only when it belongs to this customer. */
async function findOwn(context: Context) {
  const id = text(context.body.appointmentId);
  const own = isUuid(id) && (await loadUpcoming(context)).some((item) => item.id === id);
  return own ? loadManagedAppointment(context.supabase, id) : null;
}

type Managed = NonNullable<Awaited<ReturnType<typeof findOwn>>>;
const NOT_FOUND = "No such upcoming appointment for this customer. List their appointments first";

async function change(context: Context, managed: Managed, newStart: Date | null, newStaffId?: string, whyNot?: NextResponse) {
  const result = await changeForCustomer({ supabase: context.supabase, managed, newStart, newStaffId, via: "whatsapp", request: context.request });
  if ("error" in result) return whyNot ?? refuse(`${result.error}. Nothing was changed`);
  const status = !newStart ? "cancelled" : result.appointment.start_at === managed.appointment.start_at ? "updated" : "rescheduled";
  return answer({
    message: newStart ? `Changed${result.staffName ? `. It is with ${result.staffName}` : ""}` : "Cancelled",
    say: say(context.business, managed.appointment.customer_name, result.serviceName, result.appointment.start_at, status),
  });
}

/** Changes the time, the person or both. What the assistant leaves out stays as it is. */
async function move(context: Context) {
  const { supabase, business, body } = context;
  const own = await findOwn(context);
  if (!own) return refuse(NOT_FOUND);
  const { appointment } = own;
  const staff = await loadActiveStaff(supabase, business.id);
  const current = staff.find((item) => item.id === appointment.staff_id) ?? null;

  const wish = text(body.reason).slice(0, MAX_REASON_LENGTH);
  const choice = readChoice(wish, staff);
  // Some assistants send only the name.
  const found = choice.found.length ? choice.found : findStaff(wish, staff);
  if (found.length > 1) return refuseUnclear(found);
  const member = found[0] ?? (choice.anyone ? null : current);

  const before = toLocal(appointment.start_at, business.timezone);
  const date = text(body.date) || before.date;
  const time = text(body.time) || toTimeInput(before.minutes);
  const sameTime = date === before.date && time === toTimeInput(before.minutes);
  if (sameTime && (member ? member.id === appointment.staff_id : !staff.length)) {
    if (await agreeToNewTime(supabase, appointment.id)) return answer({ message: "The customer agreed to the new time", say: say(business, appointment.customer_name, own.serviceName, appointment.start_at, "confirmed") });
    const others = staff.filter((item) => item.id !== appointment.staff_id);
    return refuse(`The appointment is already at that time${current ? ` with ${current.name}` : ""}. Nothing was changed.${others.length ? ` To change who it is with, send "move" again now with the same appointmentId, date and time, and the reason "with <full name>". Others: ${nameList(others)}` : ""}`);
  }

  // Asking for anyone else at the same time means someone other than now.
  const people = sameTime && !member ? staff.filter((item) => item.id !== appointment.staff_id) : staff;
  const { start, staffIds, refusal } = await chooseSlot(context, { serviceId: appointment.service_id, staff: people, member, date, time, ignoreId: appointment.id });
  // A booking the business made may start at a time we do not offer, such as 12:10. The database still checks this person is free.
  if (!start) return sameTime && member ? change(context, own, new Date(appointment.start_at), member.id, refusal) : refusal;
  const newStaffId = staffIds.find((id) => people.some((person) => person.id === id));
  if (staff.length && !newStaffId) return refuse(`Nobody else is free at ${clock(time)}. Nothing was changed`);
  return change(context, own, start, newStaffId);
}

async function cancel(context: Context) {
  const own = await findOwn(context);
  return own ? change(context, own, null) : refuse(NOT_FOUND);
}
