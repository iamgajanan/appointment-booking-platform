import { NextResponse } from "next/server";
import { isCalendarDate, todayIn, toLocal } from "@/lib/booking/availability";
import { getBookingGuide, getBusinessType, matchService, mustPickService } from "@/lib/booking/business-type";
import { MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { changeForCustomer } from "@/lib/booking/customer-change";
import { loadDaySlots } from "@/lib/booking/day-slots";
import { loadManagedAppointment } from "@/lib/booking/managed-appointment";
import { describeVisit, getStaffGuide, loadActiveStaff, loadStaffName, splitStaff, type StaffMember } from "@/lib/booking/staff";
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
type Choice = { service: Service | null; member: StaffMember | null; reason: string };
type Context = { supabase: AdminClient; business: Business; phone: string; instance: string; body: Record<string, unknown>; request: Request };

/** An answer for the assistant to act on. Refusals are normal answers, so they are not HTTP errors. */
const answer = (body: object) => NextResponse.json({ ok: true, ...body });
const refuse = (message: string, more: object = {}) => NextResponse.json({ ok: false, message, ...more });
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

/** The service and person the customer asked for, if any, or a refusal when the business needs a clearer choice. */
async function understand({ supabase, business, body }: Context): Promise<Choice & { refusal?: NextResponse }> {
  const [services, staff] = await Promise.all([loadServices(supabase, business.id), loadActiveStaff(supabase, business.id)]);
  // The assistant names the person at the end of the reason: "toothache with Dr Asha".
  const { reason, found } = splitStaff(text(body.reason).slice(0, MAX_REASON_LENGTH), staff);
  const service = matchService(reason, services);
  const member = found.length === 1 ? found[0] : null;
  if (found.length > 1) return { service, member, reason, refusal: refuse("That name fits more than one person. Ask which one the customer means and send the full name. Nothing was booked", { people: found.map((item) => item.name) }) };
  if (service || !services.length || !mustPickService(getBusinessType(business.category || business.name))) return { service, member, reason };
  return {
    service: null, member, reason,
    refusal: refuse("This business only takes bookings for its own services. Ask the customer to choose one, then send its exact name as the reason, for both times and book. Nothing was booked", { services: services.map((item) => item.name) }),
  };
}

/** Free times on a date, or why there can be none. */
async function findTimes({ supabase, business, body }: Context, serviceId: string | null, member: { id: string; name: string } | null) {
  const date = text(body.date);
  if (!isCalendarDate(date)) return { problem: "Send the date as YYYY-MM-DD" };
  const today = todayIn(business.timezone);
  if (date < today) return { problem: `That date has passed. Today is ${today}` };
  if (!business.is_active) return { problem: "The business is not taking bookings right now" };

  const { data: settings, error } = await supabase.from("business_booking_settings").select("advance_booking_days").eq("business_id", business.id).maybeSingle();
  if (error) throw error;
  const lastDay = addDays(today, settings?.advance_booking_days ?? 30);
  if (date > lastDay) return { problem: `Bookings are open only until ${lastDay}` };

  const { slots, closed } = await loadDaySlots(supabase, business.id, business.timezone, date, { serviceId, staffId: member?.id });
  const times = slots.map((slot) => toTimeInput(toLocal(slot.value, business.timezone).minutes));
  const day = formatDay(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return { date, day, times, slots, problem: closed ? `The business is closed on ${day}` : times.length === 0 ? `No free times on ${day}${member ? ` with ${member.name}. Offer another day or someone else` : ""}` : null };
}

async function listTimes(context: Context) {
  const { service, member, refusal } = await understand(context);
  if (refusal) return refusal;
  const found = await findTimes(context, service?.id ?? null, member);
  return found.problem ? refuse(found.problem) : answer({ date: found.date, day: found.day, freeTimes: found.times, ...(member ? { with: member.name } : {}) });
}

/** The free slot the customer asked for, or a refusal that offers the nearest ones. */
async function chooseSlot(context: Context, serviceId: string | null, member: { id: string; name: string } | null) {
  const found = await findTimes(context, serviceId, member);
  if (found.problem || !found.times) return { refusal: refuse(found.problem ?? "No free times") };
  const time = text(context.body.time);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { refusal: refuse("Send the time as HH:MM, 24-hour") };
  const index = found.times.indexOf(time);
  if (index >= 0) return { start: new Date(found.slots[index].value), staffIds: found.slots[index].staffIds };

  const wanted = localToInstant(found.date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), context.business.timezone) ?? 0;
  const nearest = found.slots
    .map((slot, position) => ({ time: found.times[position], distance: Math.abs(Date.parse(slot.value) - wanted) }))
    .sort((a, b) => a.distance - b.distance).slice(0, 6).map((item) => item.time).sort();
  return { refusal: refuse(`${time} on ${found.day} is not free${member ? ` with ${member.name}` : ""}. Nothing was booked`, { nearestFreeTimes: nearest }) };
}

async function loadUpcoming({ supabase, business, phone }: Pick<Context, "supabase" | "business" | "phone">) {
  const { data, error } = await supabase
    .from("appointments")
    .select("id, customer_name, customer_phone, service_id, staff_id, reason, start_at")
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

async function listAppointments(context: Context) {
  const upcoming = await loadUpcoming(context);
  const names = await Promise.all(upcoming.map((item) => loadStaffName(context.supabase, item.staff_id)));
  return answer({
    appointments: upcoming.map((item, index) => ({ appointmentId: item.id, name: item.customer_name, reason: item.reason ?? "", ...(names[index] ? { with: names[index] } : {}), ...describeTime(item.start_at, context.business.timezone) })),
  });
}

async function book(context: Context) {
  const { supabase, business, phone, body } = context;
  const name = text(body.name);
  if (!name || name.length > MAX_NAME_LENGTH) return refuse("Ask for the customer's full name first");
  const { service, member, reason, refusal: unclear } = await understand(context);
  if (!reason) return refuse("Ask what the appointment is for first");

  const upcoming = await loadUpcoming(context);
  const wanted = localToInstant(text(body.date), Number(text(body.time).slice(0, 2)) * 60 + Number(text(body.time).slice(3, 5)), business.timezone);
  // The assistant sometimes repeats a request that already worked.
  if (wanted && upcoming.some((item) => Date.parse(item.start_at) === wanted)) return answer({ message: "This customer already has this appointment", ...describeTime(new Date(wanted).toISOString(), business.timezone) });
  if (upcoming.length >= MAX_UPCOMING) return refuse(`This customer already has ${upcoming.length} upcoming appointments. They must contact the business to book more`);

  if (unclear) return unclear;
  const { start, staffIds, refusal } = await chooseSlot(context, service?.id ?? null, member);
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

  const staffName = member?.name ?? (await loadStaffName(supabase, appointment.staff_id));
  const { data: owner } = await supabase.auth.admin.getUserById(business.owner_id);
  await sendOwnerChangeEmail({ ownerEmail: owner.user?.email, businessName: business.name, customerName: name, customerPhone: `+${phone}`, serviceName: describeVisit(reason, staffName), change: "booked", via: "whatsapp", startAt, timezone: business.timezone });
  return answer({ message: `Booked at ${business.name}${staffName ? ` with ${staffName}` : ""}`, appointmentId: appointment.id, ...describeTime(startAt, business.timezone) });
}

/** The appointment to change, only when it belongs to this customer. */
async function findOwn(context: Context) {
  const id = text(context.body.appointmentId);
  const own = isUuid(id) && (await loadUpcoming(context)).some((item) => item.id === id);
  return own ? loadManagedAppointment(context.supabase, id) : null;
}

async function change(context: Context, newStart: Date | null) {
  const managed = await findOwn(context);
  if (!managed) return refuse("No such upcoming appointment for this customer. List their appointments first");
  const result = await changeForCustomer({ supabase: context.supabase, managed, newStart, via: "whatsapp", request: context.request });
  if ("error" in result) return refuse(`${result.error}. Nothing was changed`);
  return answer({ message: newStart ? `Moved${result.staffName ? `. It is with ${result.staffName}` : ""}` : "Cancelled", ...describeTime(result.appointment.start_at, context.business.timezone) });
}

async function move(context: Context) {
  const own = await findOwn(context);
  if (!own) return refuse("No such upcoming appointment for this customer. List their appointments first");
  // The same person, unless they left.
  const member = (await loadActiveStaff(context.supabase, context.business.id)).find((item) => item.id === own.appointment.staff_id) ?? null;
  const { start, refusal } = await chooseSlot(context, own.appointment.service_id, member);
  return start ? change(context, start) : refusal;
}

async function cancel(context: Context) {
  return change(context, null);
}
