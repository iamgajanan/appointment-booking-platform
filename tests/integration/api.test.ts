import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN, ANON_KEY, BUSINESS, INACTIVE_SERVICE, indiaDate, indiaTime, OTHER_BUSINESS, OTHER_OWNER, OTHER_SERVICE, OWNER, seed, SERVICE, SERVICE_ROLE_KEY,
} from "../support/fixtures.mjs";
import { queryAs } from "../support/database.mjs";
import { startSupabaseServer } from "../support/supabase-server.mjs";

// next/headers only works inside a Next.js request, so give the routes a cookie jar.
const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...cookieJar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => void cookieJar.set(name, value),
  }),
}));
vi.mock("@/lib/notifications/email", () => ({ sendAppointmentEmail: vi.fn(), sendOwnerChangeEmail: vi.fn() }));
vi.mock("@/lib/notifications/account-email", () => ({ sendAccountEmail: vi.fn() }));
// Outside Next.js there is no response to wait for, so collect the work and let tests run it.
const afterResponse = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => void afterResponse.push(task),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

import * as Sentry from "@sentry/nextjs";
import { POST as sendAccessLink } from "@/app/api/admin/businesses/[id]/access-link/route";
import { POST as createBotKey } from "@/app/api/admin/bot-key/route";
import { PATCH as updateProfile } from "@/app/api/businesses/[id]/route";
import { PATCH as setBusinessActive } from "@/app/api/admin/businesses/[id]/route";
import { POST as addBusiness } from "@/app/api/admin/businesses/route";
import { PATCH as updateAppointment } from "@/app/api/businesses/[id]/appointments/[appointmentId]/route";
import { DELETE as removeClosure } from "@/app/api/businesses/[id]/closures/[closureId]/route";
import { POST as addClosure } from "@/app/api/businesses/[id]/closures/route";
import { PUT as saveHours } from "@/app/api/businesses/[id]/hours/route";
import { DELETE as deleteService, PATCH as changeService } from "@/app/api/businesses/[id]/services/[serviceId]/route";
import { POST as addService } from "@/app/api/businesses/[id]/services/route";
import { DELETE as deleteStaff, PATCH as changeStaff } from "@/app/api/businesses/[id]/staff/[staffId]/route";
import { DELETE as removeLogin, POST as giveLogin } from "@/app/api/businesses/[id]/staff/[staffId]/login/route";
import { POST as takeBreak } from "@/app/api/my-day/[staffId]/break/route";
import { POST as runLate } from "@/app/api/my-day/[staffId]/late/route";
import { GET as getMyDay } from "@/app/api/my-day/[staffId]/route";
import { PATCH as changeVisit } from "@/app/api/my-day/[staffId]/visits/[visitId]/route";
import { loadClients, loadOverview } from "@/lib/admin/clients";
import { POST as addStaff } from "@/app/api/businesses/[id]/staff/route";
import { DELETE as unblockTime } from "@/app/api/businesses/[id]/blocks/[blockId]/route";
import { POST as blockTime } from "@/app/api/businesses/[id]/blocks/route";
import { GET as getCalendar } from "@/app/api/businesses/[id]/calendar/route";
import { GET as listAppointments, POST as addAppointment } from "@/app/api/businesses/[id]/appointments/route";
import { GET as sendReminders } from "@/app/api/cron/appointment-reminders/route";
import { POST as createBooking } from "@/app/api/public/appointments/route";
import { GET as getAvailability } from "@/app/api/public/availability/route";
import { POST as changeBooking } from "@/app/api/public/manage/[token]/route";
import { PATCH as updateEnquiry } from "@/app/api/admin/enquiries/[id]/route";
import { POST as askBot } from "@/app/api/bot/whatsapp/route";
import { POST as requestPasswordReset } from "@/app/api/public/password-reset/route";
import { createManageToken, readManageToken } from "@/lib/booking/manage-link";
import { sendAccountEmail } from "@/lib/notifications/account-email";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

let supabase: Awaited<ReturnType<typeof startSupabaseServer>>;
const sendEmail = vi.mocked(sendAppointmentEmail);
const sendOwnerEmail = vi.mocked(sendOwnerChangeEmail);
const accountEmail = vi.mocked(sendAccountEmail);
const day = indiaDate(3);

beforeAll(async () => { supabase = await startSupabaseServer(); });
afterAll(() => supabase.close());
beforeEach(async () => {
  await seed(supabase.db);
  supabase.resetUsers();
  afterResponse.length = 0;
  accountEmail.mockReset().mockResolvedValue({ sent: true, skipped: false });
  supabase.failingTables.clear();
  cookieJar.clear();
  resetMemoryRateLimits();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabase.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY);
  vi.stubEnv("CRON_SECRET", "cron-secret");
  vi.mocked(Sentry.captureException).mockReset();
  sendOwnerEmail.mockReset().mockResolvedValue({ sent: true, skipped: false });
  sendEmail.mockReset().mockResolvedValue({ sent: true, skipped: false });
});

async function signIn(user: typeof OWNER) {
  const client = await createClient();
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
}

const countAppointments = async () =>
  (await supabase.db.query<{ count: number }>("select count(*)::int as count from appointments")).rows[0].count;

async function insertAppointment(start = indiaTime(day, "10:00"), businessId = BUSINESS.id, serviceId = SERVICE.id) {
  const end = new Date(Date.parse(start) + 30 * 60_000).toISOString();
  const { rows } = await supabase.db.query<{ id: string }>(
    "insert into appointments (business_id, service_id, customer_name, customer_email, start_at, end_at) values ($1, $2, 'Asha', 'asha@example.com', $3, $4) returning id",
    [businessId, serviceId, start, end],
  );
  return rows[0].id;
}

describe("POST /api/public/appointments", () => {
  const valid = {
    slug: BUSINESS.slug,
    serviceId: SERVICE.id,
    customerName: " Asha Rao ",
    customerPhone: "+91 98765 43210",
    customerEmail: "Asha@Example.com",
    startAt: indiaTime(day, "10:00"),
    endAt: indiaTime(day, "10:30"),
  };
  const book = (changes: object = {}) =>
    createBooking(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ ...valid, ...changes }) }));

  it("stores a cleaned-up booking and emails the customer and the owner", async () => {
    const response = await book();
    expect(response.status).toBe(201);
    const { appointment, managePath } = await response.json();
    expect(readManageToken(managePath.replace("/manage/", ""))).toBe(appointment.id);
    const { rows } = await supabase.db.query("select customer_name, customer_email, status from appointments where id = $1", [appointment.id]);
    expect(rows[0]).toEqual({ customer_name: "Asha Rao", customer_email: "asha@example.com", status: "confirmed" });
    expect(sendEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ customerEmail: "asha@example.com", serviceName: SERVICE.name, manageUrl: expect.stringContaining(managePath) }));
    expect(sendOwnerEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ change: "booked", ownerEmail: OWNER.email, customerPhone: "+91 98765 43210" }));
  });

  it("respects the business's confirmation email setting", async () => {
    await supabase.db.query("insert into business_notification_settings (business_id, email_booking_confirmation) values ($1, false)", [BUSINESS.id]);
    expect((await book()).status).toBe(201);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("accepts only one of several simultaneous bookings for a slot", async () => {
    const statuses = (await Promise.all([book(), book(), book()])).map((response) => response.status);
    expect(statuses.sort()).toEqual([201, 409, 409]);
    expect(await countAppointments()).toBe(1);
  });

  it.each([
    ["a missing name", { customerName: " " }, 400],
    ["an overlong name", { customerName: "a".repeat(121) }, 400],
    ["a bad phone number", { customerPhone: "call me" }, 400],
    ["a bad email", { customerEmail: "nope" }, 400],
    ["an invalid date", { startAt: "soon" }, 400],
    ["a past time", { startAt: "2020-01-01T10:00:00Z", endAt: "2020-01-01T10:30:00Z" }, 400],
    ["an unknown business", { slug: "missing" }, 404],
    ["an inactive service", { serviceId: INACTIVE_SERVICE.id }, 400],
    ["another business's service", { serviceId: OTHER_SERVICE.id }, 400],
    ["a holiday", { startAt: indiaTime(indiaDate(5), "10:00"), endAt: indiaTime(indiaDate(5), "10:30") }, 409],
    ["a time outside working hours", { startAt: indiaTime(day, "20:00"), endAt: indiaTime(day, "20:30") }, 409],
  ])("rejects %s", async (_name, changes, status) => {
    await supabase.db.query("insert into business_closures (business_id, starts_on, ends_on) values ($1, $2, $2)", [BUSINESS.id, indiaDate(5)]);
    expect((await book(changes)).status).toBe(status);
    expect(await countAppointments()).toBe(0);
  });

  it("rejects malformed JSON", async () => {
    const response = await createBooking(new Request("http://localhost/", { method: "POST", body: "{" }));
    expect(response.status).toBe(400);
  });

  it("reports server faults to Sentry as a 500", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect((await book()).status).toBe(500);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });

  it("reports a database outage instead of saying the business does not exist", async () => {
    supabase.failingTables.add("businesses");
    expect((await book()).status).toBe(503);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });

  it("does not report ordinary customer mistakes", async () => {
    await book({ customerEmail: "nope" });
    await book({ slug: "missing" });
    await book({ startAt: indiaTime(day, "20:00"), endAt: indiaTime(day, "20:30") });
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("limits repeated attempts from one address", async () => {
    for (let i = 0; i < 20; i += 1) expect((await book({ customerName: "" })).status).toBe(400);
    expect((await book()).status).toBe(429);
    expect(await countAppointments()).toBe(0);
  });
});

describe("GET /api/public/availability", () => {
  const availability = (query: Record<string, string>) =>
    getAvailability(new Request(`http://localhost/?${new URLSearchParams(query)}`));

  it("offers a full day in the business's timezone, minus the booked slot", async () => {
    const before = await (await availability({ slug: BUSINESS.slug, date: day, serviceId: SERVICE.id })).json();
    expect(before.slots).toHaveLength(16);
    expect(before.slots[0]).toEqual({ label: "9:00 AM", value: indiaTime(day, "09:00") });

    await insertAppointment();
    const after = await (await availability({ slug: BUSINESS.slug, date: day, serviceId: SERVICE.id })).json();
    const missing = before.slots.filter((slot: { value: string }) => !after.slots.some((item: { value: string }) => item.value === slot.value));
    expect(missing).toEqual([{ label: "10:00 AM", value: indiaTime(day, "10:00") }]);
  });

  it("offers nothing on past dates", async () => {
    expect((await (await availability({ slug: BUSINESS.slug, date: indiaDate(-1) })).json()).slots).toEqual([]);
  });

  it.each([
    ["no date", { slug: BUSINESS.slug }, 400],
    ["an impossible date", { slug: BUSINESS.slug, date: "2027-02-30" }, 400],
    ["a malformed service", { slug: BUSINESS.slug, date: day, serviceId: "x" }, 400],
    ["an unknown business", { slug: "missing", date: day }, 404],
  ])("rejects %s", async (_name, query, status) => {
    expect((await availability(query as Record<string, string>)).status).toBe(status);
  });

  it("returns an error, not every slot, when bookings cannot be read", async () => {
    supabase.failingTables.add("appointments");
    expect((await availability({ slug: BUSINESS.slug, date: day })).status).toBe(503);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
    expect(Sentry.flush).toHaveBeenCalled();
  });
});

describe("POST /api/public/manage/[token]", () => {
  const change = (token: string, body: object) =>
    changeBooking(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ token }) });
  const read = async (id: string) =>
    (await supabase.db.query<{ status: string; start_at: Date }>("select status, start_at from appointments where id = $1", [id])).rows[0];

  it("cancels, frees the time, and tells the customer and the owner", async () => {
    const id = await insertAppointment();
    expect((await change(createManageToken(id), { action: "cancel" })).status).toBe(200);
    expect((await read(id)).status).toBe("cancelled");
    await expect(insertAppointment()).resolves.toBeDefined();
    expect(sendEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: "cancelled", customerEmail: "asha@example.com" }));
    expect(sendOwnerEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ change: "cancelled", ownerEmail: OWNER.email }));
    expect((await change(createManageToken(id), { action: "cancel" })).status).toBe(409);
  });

  it("moves to a free time and keeps the service's length", async () => {
    const id = await insertAppointment();
    const response = await change(createManageToken(id), { action: "reschedule", startAt: indiaTime(day, "15:00") });
    expect(response.status).toBe(200);
    const { appointment } = await response.json();
    expect(Date.parse(appointment.end_at) - Date.parse(appointment.start_at)).toBe(30 * 60_000);
    expect((await read(id)).start_at.toISOString()).toBe(indiaTime(day, "15:00"));
    expect(sendOwnerEmail).toHaveBeenCalledWith(expect.objectContaining({ change: "rescheduled", ownerEmail: OWNER.email }));
  });

  it("refuses times that are taken, outside hours, on a holiday or in the past", async () => {
    const id = await insertAppointment();
    await insertAppointment(indiaTime(day, "11:00"));
    await supabase.db.query("insert into business_closures (business_id, starts_on, ends_on) values ($1, $2, $2)", [BUSINESS.id, indiaDate(5)]);
    for (const startAt of [indiaTime(day, "11:00"), indiaTime(day, "20:00"), indiaTime(indiaDate(5), "10:00"), indiaTime(indiaDate(-1), "10:00")]) {
      expect((await change(createManageToken(id), { action: "reschedule", startAt })).status, startAt).toBe(409);
    }
    expect((await read(id)).start_at.toISOString()).toBe(indiaTime(day, "10:00"));
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("enforces the business's notice period", async () => {
    const id = await insertAppointment();
    await supabase.db.query("update business_booking_settings set cancellation_notice_hours = 168");
    const response = await change(createManageToken(id), { action: "cancel" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("too close");
    expect((await read(id)).status).toBe("confirmed");
  });

  it("rejects a token for a different appointment and unknown actions", async () => {
    const id = await insertAppointment();
    const [, signature] = createManageToken(crypto.randomUUID()).split(".");
    expect((await change(`${id}.${signature}`, { action: "cancel" })).status).toBe(404);
    expect((await change(createManageToken(crypto.randomUUID()), { action: "cancel" })).status).toBe(404);
    expect((await change(createManageToken(id), { action: "delete" })).status).toBe(400);
    expect((await change(createManageToken(id), { action: "reschedule", startAt: "soon" })).status).toBe(400);
    expect((await read(id)).status).toBe("confirmed");
  });

  it("lets only one of two simultaneous changes through", async () => {
    const token = createManageToken(await insertAppointment());
    const statuses = (await Promise.all([
      change(token, { action: "reschedule", startAt: indiaTime(day, "15:00") }),
      change(token, { action: "cancel" }),
    ])).map((response) => response.status);
    expect(statuses.sort()).toEqual([200, 409]);
    expect(sendOwnerEmail).toHaveBeenCalledOnce();
  });

  it("reports a database outage", async () => {
    const id = await insertAppointment();
    supabase.failingTables.add("businesses");
    expect((await change(createManageToken(id), { action: "cancel" })).status).toBe(500);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
  });
});

describe("owner APIs", () => {
  const params = (id: string, appointmentId = "") => ({ params: Promise.resolve({ id, appointmentId }) });
  const patch = (appointmentId: string, body: object, businessId = BUSINESS.id) =>
    updateAppointment(new Request("http://localhost/", { method: "PATCH", body: JSON.stringify(body) }), params(businessId, appointmentId));

  it("require a signed-in user", async () => {
    expect((await listAppointments(new Request("http://localhost/"), params(BUSINESS.id))).status).toBe(401);
    expect((await patch(crypto.randomUUID(), { status: "cancelled" })).status).toBe(401);
  });

  it("hide other businesses' appointments", async () => {
    const id = await insertAppointment();
    await signIn(OTHER_OWNER);
    expect((await listAppointments(new Request("http://localhost/"), params(BUSINESS.id))).status).toBe(404);
    expect((await patch(id, { status: "cancelled" })).status).toBe(404);
    // Their own business id must not unlock someone else's appointment.
    expect((await patch(id, { status: "cancelled" }, OTHER_BUSINESS.id)).status).toBe(404);
  });

  it("list and filter the owner's appointments", async () => {
    await insertAppointment();
    await signIn(OWNER);
    const list = async (query: string) =>
      (await (await listAppointments(new Request(`http://localhost/?${query}`), params(BUSINESS.id))).json()).appointments;
    expect(await list("customer=ash")).toHaveLength(1);
    expect(await list("customer=nobody")).toEqual([]);
    expect(await list("status=cancelled")).toEqual([]);
  });

  it("cancel and reschedule, and email the customer", async () => {
    const id = await insertAppointment();
    await signIn(OWNER);
    const moved = await patch(id, { start_at: indiaTime(day, "11:00"), end_at: indiaTime(day, "11:30") });
    expect(moved.status).toBe(200);
    expect(sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ status: "rescheduled", timezone: "Asia/Kolkata" }));
    expect((await patch(id, { status: "cancelled" })).status).toBe(200);
    expect(sendEmail).toHaveBeenLastCalledWith(expect.objectContaining({ status: "cancelled" }));
    // A cancelled appointment cannot be moved.
    expect((await patch(id, { start_at: indiaTime(day, "12:00"), end_at: indiaTime(day, "12:30") })).status).toBe(409);
  });

  it("refuse to reschedule onto another booking or outside working hours", async () => {
    const id = await insertAppointment();
    await insertAppointment(indiaTime(day, "11:00"));
    await signIn(OWNER);
    expect((await patch(id, { start_at: indiaTime(day, "11:00"), end_at: indiaTime(day, "11:30") })).status).toBe(409);
    expect((await patch(id, { start_at: indiaTime(day, "20:00"), end_at: indiaTime(day, "20:30") })).status).toBe(400);
  });

  it("save a lunch break, which customers then cannot book", async () => {
    const save = (hours: object[]) =>
      saveHours(new Request("http://localhost/", { method: "PUT", body: JSON.stringify({ hours }) }), params(BUSINESS.id));
    const week = (periods: [string, string][]) =>
      [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) => periods.map(([startTime, endTime]) => ({ dayOfWeek, startTime, endTime })));
    expect((await save(week([["09:00", "13:00"]]))).status).toBe(401);

    await signIn(OWNER);
    // Saved out of order on purpose: customers must still see times in order.
    expect((await save(week([["14:00", "17:00"], ["09:00", "13:00"]]))).status).toBe(200);
    const response = await getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${day}`));
    const labels = (await response.json()).slots.map((slot: { label: string }) => slot.label);
    expect(labels).toHaveLength(14);
    expect(labels.slice(6, 10)).toEqual(["12:00 PM", "12:30 PM", "2:00 PM", "2:30 PM"]);

    const overlap = await save(week([["09:00", "13:00"], ["12:00", "17:00"]]));
    expect(overlap.status).toBe(400);
    expect((await overlap.json()).error).toBe("Sunday: time periods must not overlap.");
    const { rows } = await supabase.db.query<{ count: number }>("select count(*)::int as count from business_hours where business_id = $1", [BUSINESS.id]);
    expect(rows[0].count).toBe(14);
  });

  it("add, edit, hide and delete a service", async () => {
    const send = (body: object) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
    const serviceParams = (serviceId: string, id = BUSINESS.id) => ({ params: Promise.resolve({ id, serviceId }) });
    const details = { name: "Cleaning", description: "", durationMinutes: 45, price: "800" };
    expect((await changeService(send(details), serviceParams(SERVICE.id))).status).toBe(401);

    await signIn(OWNER);
    const added = await addService(send(details), params(BUSINESS.id));
    expect(added.status).toBe(201);
    const { service } = await added.json();
    const edited = await changeService(send({ ...details, name: "Deep cleaning", price: 1200 }), serviceParams(service.id));
    expect(await edited.json()).toMatchObject({ service: { name: "Deep cleaning", duration_minutes: 45, price: 1200, is_active: true } });
    expect((await changeService(send({ ...details, name: "" }), serviceParams(service.id))).status).toBe(400);
    expect((await changeService(send({ ...details, durationMinutes: 1 }), serviceParams(service.id))).status).toBe(400);

    // Hiding a service stops new bookings and keeps its details.
    expect(await (await changeService(send({ isActive: false }), serviceParams(SERVICE.id))).json()).toMatchObject({ service: { name: SERVICE.name, is_active: false } });
    const booking = await createBooking(send({ slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Asha", startAt: indiaTime(day, "10:00"), endAt: indiaTime(day, "10:30") }));
    expect(booking.status).toBe(400);

    // Someone else's service, by either business id.
    expect((await changeService(send({ isActive: false }), serviceParams(OTHER_SERVICE.id))).status).toBe(404);
    expect((await changeService(send({ isActive: false }), serviceParams(OTHER_SERVICE.id, OTHER_BUSINESS.id))).status).toBe(404);
    expect((await deleteService(send({}), serviceParams(service.id))).status).toBe(200);
    expect((await deleteService(send({}), serviceParams(service.id))).status).toBe(404);
  });

  it("add a walk-in, and insist on times the rules refuse", async () => {
    const add = (body: object, id = BUSINESS.id) =>
      addAppointment(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ customerName: "Ravi", serviceId: SERVICE.id, startAt: indiaTime(day, "10:00"), ...body }) }), params(id));
    expect((await add({})).status).toBe(401);
    await signIn(OWNER);
    expect((await add({}, OTHER_BUSINESS.id)).status).toBe(404);
    expect((await add({ customerName: " " })).status).toBe(400);
    expect((await add({ customerPhone: "call me" })).status).toBe(400);
    expect((await add({ customerEmail: "nope" })).status).toBe(400);
    expect((await add({ startAt: "soon" })).status).toBe(400);
    expect((await add({ serviceId: OTHER_SERVICE.id })).status).toBe(404);

    const added = await add({ customerEmail: "Ravi@Example.com" });
    expect(added.status).toBe(201);
    expect(await added.json()).toMatchObject({ emailSent: true, appointment: { end_at: expect.any(String) } });
    expect(sendEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ customerEmail: "ravi@example.com", manageUrl: expect.stringContaining("/manage/") }));
    // The owner made this booking, so they need no email about it.
    expect(sendOwnerEmail).not.toHaveBeenCalled();

    const overlap = await add({ override: true });
    expect(overlap.status).toBe(409);
    expect(await overlap.json()).toMatchObject({ canOverride: false });

    const late = await add({ startAt: indiaTime(day, "20:00") });
    expect(late.status).toBe(409);
    expect(await late.json()).toEqual({ error: "The selected time is outside business hours", canOverride: true });
    expect((await add({ startAt: indiaTime(day, "20:00"), override: true })).status).toBe(201);

    // A visit that already happened is recorded without a confirmation.
    sendEmail.mockClear();
    expect((await add({ startAt: indiaTime(indiaDate(-1), "10:00"), override: true, customerEmail: "ravi@example.com" })).status).toBe(201);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("move an appointment past closing time only when the owner insists, and the customer cannot", async () => {
    const id = await insertAppointment();
    const times = { start_at: indiaTime(day, "20:00"), end_at: indiaTime(day, "20:30") };
    await signIn(OWNER);
    expect(await (await patch(id, times)).json()).toMatchObject({ canOverride: true });
    expect((await patch(id, { ...times, override: true })).status).toBe(200);
    const customerMove = await changeBooking(
      new Request("http://localhost/", { method: "POST", body: JSON.stringify({ action: "reschedule", startAt: indiaTime(day, "21:00") }) }),
      { params: Promise.resolve({ token: createManageToken(id) }) },
    );
    expect(customerMove.status).toBe(409);
  });

  it("block time, hide it from customers, and unblock it", async () => {
    const block = (body: object, id = BUSINESS.id) => blockTime(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }), params(id));
    const lunch = { startAt: indiaTime(day, "10:00"), endAt: indiaTime(day, "11:30"), reason: "Team meeting" };
    const slots = async () => (await (await getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${day}`))).json()).slots as { label: string }[];
    expect((await block(lunch)).status).toBe(401);
    await insertAppointment();
    await signIn(OWNER);
    expect((await block(lunch, OTHER_BUSINESS.id)).status).toBe(404);
    expect((await block({ ...lunch, endAt: lunch.startAt })).status).toBe(400);
    expect((await block({ ...lunch, endAt: indiaTime(indiaDate(5), "10:00") })).status).toBe(400);
    expect((await block({ startAt: indiaTime(indiaDate(-1), "10:00"), endAt: indiaTime(indiaDate(-1), "11:00") })).status).toBe(400);

    const added = await block(lunch);
    expect(added.status).toBe(201);
    const { block: saved, existingBookings } = await added.json();
    expect(existingBookings).toBe(1);
    expect((await slots()).map((slot) => slot.label).slice(0, 4)).toEqual(["9:00 AM", "9:30 AM", "11:30 AM", "12:00 PM"]);
    // The reason is the owner's own note.
    expect(JSON.stringify(await (await getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${day}`))).json())).not.toContain("Team meeting");
    const booking = await createBooking(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Asha", startAt: indiaTime(day, "11:00"), endAt: indiaTime(day, "11:30") }) }));
    expect(booking.status).toBe(409);

    const calendar = async (month: string) => getCalendar(new Request(`http://localhost/?month=${month}`), params(BUSINESS.id));
    expect(await (await calendar(day.slice(0, 7))).json()).toMatchObject({ appointments: [{ customer_name: "Asha", service_name: SERVICE.name }], blocks: [{ reason: "Team meeting" }] });
    expect((await calendar("2027-13")).status).toBe(400);

    const remove = (id: string) => unblockTime(new Request("http://localhost/"), { params: Promise.resolve({ id, blockId: saved.id }) });
    await signIn(OTHER_OWNER);
    expect((await getCalendar(new Request("http://localhost/?month=2027-01"), params(BUSINESS.id))).status).toBe(404);
    expect((await remove(BUSINESS.id)).status).toBe(404);
    expect((await remove(OTHER_BUSINESS.id)).status).toBe(404);
    await signIn(OWNER);
    expect((await remove(BUSINESS.id)).status).toBe(200);
    expect(await slots()).toHaveLength(15);
  });

  it("add and remove a day off", async () => {
    const add = (body: object, businessId = BUSINESS.id) =>
      addClosure(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }), params(businessId));
    const availability = async () =>
      (await getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${day}`))).json();
    expect((await add({ startsOn: day })).status).toBe(401);

    await insertAppointment();
    await signIn(OWNER);
    expect((await add({ startsOn: day }, OTHER_BUSINESS.id)).status).toBe(404);
    expect((await add({ startsOn: "2027-02-30" })).status).toBe(400);
    expect((await add({ startsOn: indiaDate(-2) })).status).toBe(400);
    expect((await add({ startsOn: day, endsOn: indiaDate(1) })).status).toBe(400);

    const added = await add({ startsOn: day, reason: "Diwali" });
    expect(added.status).toBe(201);
    const { closure, existingBookings } = await added.json();
    expect(existingBookings).toBe(1);
    expect(await availability()).toMatchObject({ slots: [], closed: { reason: "Diwali" } });

    const remove = (businessId: string) =>
      removeClosure(new Request("http://localhost/", { method: "DELETE" }), { params: Promise.resolve({ id: businessId, closureId: closure.id }) });
    await signIn(OTHER_OWNER);
    expect((await remove(BUSINESS.id)).status).toBe(404);
    expect((await remove(OTHER_BUSINESS.id)).status).toBe(404);
    await signIn(OWNER);
    expect((await remove(BUSINESS.id)).status).toBe(200);
    expect((await availability()).slots).toHaveLength(15);
  });
});

describe("platform admin APIs", () => {
  const request = (body: object = {}) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  const details = { name: "New Clinic", ownerName: "Meera", ownerEmail: "Meera@Example.com", timezone: "Asia/Kolkata" };
  const countBusinesses = async () =>
    (await supabase.db.query<{ count: number }>("select count(*)::int as count from businesses")).rows[0].count;

  it("do not exist for visitors or business owners", async () => {
    const attempt = async () => [
      (await addBusiness(request(details))).status,
      (await setBusinessActive(request({ isActive: false }), params(BUSINESS.id))).status,
      (await sendAccessLink(request(), params(BUSINESS.id))).status,
    ];
    expect(await attempt()).toEqual([404, 404, 404]);
    await signIn(OWNER);
    expect(await attempt()).toEqual([404, 404, 404]);
    expect(await countBusinesses()).toBe(2);
    expect(accountEmail).not.toHaveBeenCalled();
  });

  it("fail closed when admin access cannot be checked", async () => {
    await signIn(ADMIN);
    supabase.failingTables.add("platform_admins");
    expect((await addBusiness(request(details))).status).toBe(500);
    expect(await countBusinesses()).toBe(2);
  });

  it("add a business, invite its owner, and let the owner see only that business", async () => {
    await signIn(ADMIN);
    const response = await addBusiness(request(details));
    expect(response.status).toBe(201);
    const { business, emailSent } = await response.json();
    expect(emailSent).toBe(true);
    expect(business.slug).toMatch(/^new-clinic-[0-9a-f]{5}$/);
    expect((await supabase.db.query("select 1 from business_booking_settings where business_id = $1", [business.id])).rows).toHaveLength(1);
    expect(accountEmail).toHaveBeenCalledExactlyOnceWith("meera@example.com", expect.objectContaining({ kind: "invite", businessName: "New Clinic" }));

    const { url } = accountEmail.mock.calls[0][1];
    const link = new URLSearchParams(new URL(url).hash.slice(1));
    cookieJar.clear();
    const client = await createClient();
    expect((await client.auth.verifyOtp({ token_hash: link.get("token")!, type: "invite" })).error).toBeNull();
    expect((await client.from("businesses").select("name")).data).toEqual([{ name: "New Clinic" }]);
    // The link works once.
    expect((await client.auth.verifyOtp({ token_hash: link.get("token")!, type: "invite" })).error).not.toBeNull();
  });

  it("add a second business to an existing login without resetting its password", async () => {
    await signIn(ADMIN);
    expect((await addBusiness(request({ ...details, ownerEmail: OWNER.email }))).status).toBe(201);
    expect(accountEmail).toHaveBeenCalledExactlyOnceWith(OWNER.email, expect.objectContaining({ kind: "business-added", url: "http://localhost/login" }));
    const { rows } = await supabase.db.query("select 1 from businesses where owner_id = $1", [OWNER.id]);
    expect(rows).toHaveLength(2);
  });

  it("say when the invitation email failed", async () => {
    await signIn(ADMIN);
    accountEmail.mockResolvedValue({ sent: false, skipped: false });
    expect(await (await addBusiness(request(details))).json()).toMatchObject({ emailSent: false });
  });

  it("leave nothing half-made when setup fails", async () => {
    await signIn(ADMIN);
    supabase.failingTables.add("business_booking_settings");
    expect((await addBusiness(request(details))).status).toBe(500);
    expect(await countBusinesses()).toBe(2);
    expect(accountEmail).not.toHaveBeenCalled();
  });

  it.each([[{ name: " " }], [{ ownerName: "" }], [{ ownerEmail: "nope" }], [{ timezone: "Mars/Base" }]])("reject %j", async (change) => {
    await signIn(ADMIN);
    expect((await addBusiness(request({ ...details, ...change }))).status).toBe(400);
    expect(await countBusinesses()).toBe(2);
  });

  it("pause and resume bookings without touching existing ones", async () => {
    const id = await insertAppointment();
    await signIn(ADMIN);
    const availability = () => getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${day}`));
    const book = () => createBooking(request({
      slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Asha", startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30"),
    }));
    expect((await setBusinessActive(request({ isActive: false }), params(BUSINESS.id))).status).toBe(200);
    expect((await availability()).status).toBe(409);
    expect((await book()).status).toBe(400);
    const cancel = await changeBooking(request({ action: "cancel" }), { params: Promise.resolve({ token: createManageToken(id) }) });
    expect(cancel.status).toBe(200);

    expect((await setBusinessActive(request({ isActive: true }), params(BUSINESS.id))).status).toBe(200);
    expect((await book()).status).toBe(201);
    expect((await setBusinessActive(request({ isActive: "no" }), params(BUSINESS.id))).status).toBe(400);
    expect((await setBusinessActive(request({ isActive: true }), params(crypto.randomUUID()))).status).toBe(404);
    expect((await setBusinessActive(request({ isActive: true }), params("x"))).status).toBe(404);
  });

  it("set the plan, with one WhatsApp connection per business", async () => {
    await signIn(ADMIN);
    const set = (change: object, id = BUSINESS.id) => setBusinessActive(request(change), params(id));
    expect((await set({ plan: "gold" })).status).toBe(400);
    expect((await set({ plan: "toString" })).status).toBe(400);
    expect((await set({ plan: "ai", instance: " clinic " })).status).toBe(200);
    expect((await set({ plan: "messages", instance: "clinic" }, OTHER_BUSINESS.id)).status).toBe(409);
    const saved = async () => (await supabase.db.query("select plan, whatsapp_enabled, whatsapp_instance, is_active from businesses where id = $1", [BUSINESS.id])).rows[0];
    expect(await saved()).toEqual({ plan: "ai", whatsapp_enabled: true, whatsapp_instance: "clinic", is_active: true });
    expect((await set({ plan: "basic", instance: "clinic" })).status).toBe(200);
    expect(await saved()).toEqual({ plan: "basic", whatsapp_enabled: false, whatsapp_instance: null, is_active: true });
    await signIn(OWNER);
    expect((await set({ plan: "ai" })).status).toBe(404);
  });

  it("activate a client from the website once", async () => {
    await supabase.db.exec("delete from enquiries");
    const { rows: [{ id }] } = await supabase.db.query<{ id: string }>(
      "insert into enquiries (name, business_name, email, phone, city, business_type) values ('Meera', 'Meera Dental', 'meera@example.com', '9876543210', 'Pune', 'Dental clinic') returning id");
    const mark = (status: string, enquiry = id) => updateEnquiry(request({ status }), params(enquiry));
    expect((await mark("contacted")).status).toBe(404);
    await signIn(OWNER);
    expect((await mark("contacted")).status).toBe(404);
    await signIn(ADMIN);
    expect((await mark("contacted")).status).toBe(200);
    // Only adding the business activates a client.
    expect((await mark("activated")).status).toBe(400);
    expect((await mark("contacted", crypto.randomUUID())).status).toBe(404);

    expect((await addBusiness(request({ ...details, enquiryId: "x" }))).status).toBe(404);
    const { business } = await (await addBusiness(request({ ...details, enquiryId: id }))).json();
    expect((await supabase.db.query("select status, business_id from enquiries")).rows).toEqual([{ status: "activated", business_id: business.id }]);
    expect((await addBusiness(request({ ...details, enquiryId: id }))).status).toBe(409);
    expect((await mark("declined")).status).toBe(404);
    const { data } = await (await createClient()).from("enquiries").select("id");
    expect(data ?? []).toEqual([]);
  });

  it("choose the plan when adding a business", async () => {
    await signIn(ADMIN);
    expect((await addBusiness(request({ ...details, plan: "gold" }))).status).toBe(400);
    const { business } = await (await addBusiness(request({ ...details, plan: "messages" }))).json();
    const { rows } = await supabase.db.query("select plan, whatsapp_enabled, whatsapp_instance from businesses where id = $1", [business.id]);
    expect(rows).toEqual([{ plan: "messages", whatsapp_enabled: true, whatsapp_instance: expect.stringMatching(/^appointly-/) }]);
  });

  it("send a reset to active owners, and a fresh invitation to owners who never signed in", async () => {
    await signIn(ADMIN);
    expect((await sendAccessLink(request(), params(BUSINESS.id))).status).toBe(200);
    expect(accountEmail).toHaveBeenLastCalledWith(OWNER.email, expect.objectContaining({ kind: "reset" }));

    const { business } = await (await addBusiness(request(details))).json();
    expect((await sendAccessLink(request(), params(business.id))).status).toBe(200);
    expect(accountEmail).toHaveBeenLastCalledWith("meera@example.com", expect.objectContaining({ kind: "invite" }));

    accountEmail.mockResolvedValue({ sent: false, skipped: false });
    expect((await sendAccessLink(request(), params(BUSINESS.id))).status).toBe(502);
  });
});

describe("POST /api/bot/whatsapp", () => {
  const PATIENT = "919876543210";
  const STRANGER = "918888877777";
  let key = "";
  const ask = async (action: string, body: object = {}, { phone = PATIENT, instance = "asha-clinic", token = key } = {}) => {
    const response = await askBot(new Request("http://localhost/", {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, instance, customerPhone: phone, ...body }),
    }));
    return { status: response.status, ...(await response.json()) };
  };
  const booking = { date: day, time: "10:00", name: "Asha Rao", reason: "Bad headache since Monday" };

  beforeEach(async () => {
    await signIn(ADMIN);
    key = (await (await createBotKey()).json()).key;
    cookieJar.clear();
    await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'asha-clinic' where id = $1", [BUSINESS.id]);
  });

  it("needs the current key", async () => {
    expect((await ask("times", { date: day }, { token: "wrong" })).status).toBe(401);
    const old = key;
    await signIn(ADMIN);
    key = (await (await createBotKey()).json()).key;
    expect((await ask("times", { date: day }, { token: old })).status).toBe(401);
    expect((await ask("times", { date: day })).status).toBe(200);
    await signIn(OWNER);
    expect((await createBotKey()).status).toBe(404);
    const { rows } = await supabase.db.query<{ secret_hash: string }>("select secret_hash from platform_secrets");
    expect(rows).toHaveLength(1);
    expect(rows[0].secret_hash).not.toContain(key);
  });

  it("answers only for a business with WhatsApp on", async () => {
    expect(await ask("business")).toMatchObject({ ok: true, enabled: true, businessName: BUSINESS.name, acceptingBookings: true, openingHours: expect.stringContaining("Monday: 09:00 to 17:00") });
    expect(await ask("business", {}, { instance: "unknown" })).toMatchObject({ ok: false, enabled: false });
    await supabase.db.query("update businesses set plan = 'basic', whatsapp_enabled = false where id = $1", [BUSINESS.id]);
    expect(await ask("book", booking)).toMatchObject({ ok: false, enabled: false });
    expect((await ask("nonsense")).status).toBe(400);
    expect((await ask("toString")).status).toBe(400);
    expect((await ask("list", {}, { phone: "me" })).status).toBe(400);
  });

  it("says nothing unless the plan and the owner both allow the AI receptionist", async () => {
    await supabase.db.query("update businesses set plan = 'messages' where id = $1", [BUSINESS.id]);
    for (const action of ["business", "times", "book", "list"]) expect(await ask(action, booking), action).toMatchObject({ ok: false, enabled: false });
    await supabase.db.query("update businesses set plan = 'ai' where id = $1", [BUSINESS.id]);
    await supabase.db.query("insert into business_notification_settings (business_id, ai_receptionist) values ($1, false)", [BUSINESS.id]);
    expect(await ask("book", booking)).toMatchObject({ ok: false, enabled: false });
    // They still count as someone who wrote first, so confirmations can reach them.
    expect((await supabase.db.query("select phone from whatsapp_contacts")).rows).toEqual([{ phone: PATIENT }]);
    expect((await supabase.db.query("select 1 from appointments")).rows).toHaveLength(0);
  });

  it("books a free time with the patient's reason, and tells the owner", async () => {
    const times = await ask("times", { date: day });
    expect(times.freeTimes).toContain("10:00");
    expect(await ask("book", { ...booking, reason: " " })).toMatchObject({ ok: false });
    expect(await ask("book", booking)).toMatchObject({ ok: true, message: `Booked at ${BUSINESS.name}`, say: expect.stringMatching(/^Hi Asha Rao,\n\nYour appointment at \*.+\* is confirmed\.\n\nWhen: .+10:00 am\nWhat: Bad headache since Monday\n/) });
    const { rows } = await supabase.db.query("select customer_name, customer_phone, reason, source, service_id, start_at from appointments");
    expect(rows).toEqual([{ customer_name: "Asha Rao", customer_phone: `+${PATIENT}`, reason: booking.reason, source: "whatsapp", service_id: null, start_at: new Date(indiaTime(day, "10:00")) }]);
    expect(sendOwnerEmail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ownerEmail: OWNER.email, change: "booked", via: "whatsapp", serviceName: booking.reason }));

    // The assistant repeating itself must not book twice or alarm the patient.
    expect(await ask("book", booking)).toMatchObject({ ok: true, message: expect.stringContaining("already") });
    // Someone else is offered the nearest free times instead.
    const taken = await ask("book", booking, { phone: STRANGER });
    expect(taken).toMatchObject({ ok: false, nearestFreeTimes: expect.arrayContaining(["09:30", "10:30"]) });
    expect(taken.nearestFreeTimes).not.toContain("10:00");
    expect((await supabase.db.query("select 1 from appointments")).rows).toHaveLength(1);

    // The owner's calendar shows the reason, not a service.
    await signIn(OWNER);
    const calendar = await getCalendar(new Request(`http://localhost/?month=${day.slice(0, 7)}`), { params: Promise.resolve({ id: BUSINESS.id }) });
    expect((await calendar.json()).appointments).toMatchObject([{ service_name: booking.reason, source: "whatsapp" }]);
  });

  it.each([
    ["a past date", { date: indiaDate(-1) }], ["a date too far ahead", { date: indiaDate(200) }], ["a bad date", { date: "tomorrow" }],
    ["a bad time", { time: "10 am" }], ["closing time", { time: "20:00" }], ["a time between slots", { time: "10:10" }],
  ])("refuses %s and books nothing", async (_, change) => {
    expect(await ask("book", { ...booking, ...change })).toMatchObject({ status: 200, ok: false });
    expect((await supabase.db.query("select 1 from appointments")).rows).toHaveLength(0);
  });

  it("respects blocked time, days off and a paused business", async () => {
    await supabase.db.query("insert into business_time_blocks (business_id, start_at, end_at) values ($1, $2, $3)", [BUSINESS.id, indiaTime(day, "10:00"), indiaTime(day, "11:00")]);
    expect((await ask("times", { date: day })).freeTimes).not.toContain("10:00");
    await supabase.db.query("insert into business_closures (business_id, starts_on, ends_on, reason) values ($1, $2, $2, 'Private family event')", [BUSINESS.id, day]);
    const closed = await ask("times", { date: day });
    expect(closed).toMatchObject({ ok: false, message: expect.stringContaining("closed") });
    expect(JSON.stringify(closed)).not.toContain("family");
    await supabase.db.query("update businesses set is_active = false where id = $1", [BUSINESS.id]);
    expect(await ask("book", { ...booking, date: indiaDate(4) })).toMatchObject({ ok: false });
    expect(await ask("business")).toMatchObject({ acceptingBookings: false });
  });

  it("lets patients list, move and cancel only their own appointments", async () => {
    const { appointmentId } = await ask("book", booking);
    expect((await ask("list")).appointments).toMatchObject([{ appointmentId, reason: booking.reason }]);
    expect((await ask("list", {}, { phone: STRANGER })).appointments).toEqual([]);
    for (const action of ["move", "cancel"]) {
      expect(await ask(action, { appointmentId, date: day, time: "11:00" }, { phone: STRANGER })).toMatchObject({ ok: false });
      expect(await ask(action, { appointmentId: "x", date: day, time: "11:00" })).toMatchObject({ ok: false });
    }
    expect(await ask("move", { appointmentId, date: day, time: "20:00" })).toMatchObject({ ok: false, nearestFreeTimes: expect.any(Array) });
    expect(await ask("move", { appointmentId, date: day, time: "11:00" })).toMatchObject({ ok: true, message: "Changed", say: expect.stringMatching(/moved to a new time[^]+11:00/) });
    expect(sendOwnerEmail).toHaveBeenLastCalledWith(expect.objectContaining({ change: "rescheduled", via: "whatsapp", serviceName: booking.reason }));
    expect(await ask("cancel", { appointmentId })).toMatchObject({ ok: true, message: "Cancelled" });
    expect((await ask("list")).appointments).toEqual([]);
    expect(await ask("cancel", { appointmentId })).toMatchObject({ ok: false });
  });

  it("books only a salon's own services, each with its own length", async () => {
    await supabase.db.query("update businesses set category = 'Salon' where id = $1", [BUSINESS.id]);
    await supabase.db.query("insert into services (business_id, name, duration_minutes, price) values ($1, 'Hair colour', 120, 2500)", [BUSINESS.id]);
    expect(await ask("business")).toMatchObject({ bookingGuide: expect.stringMatching(/^This is now: Salon\..+earlier messages/), services: expect.stringMatching(/Hair colour \(120 minutes, ₹2,500\)/) });
    for (const reason of ["headache", ""]) {
      expect(await ask("times", { date: day, reason })).toMatchObject({ ok: false, services: expect.arrayContaining(["Hair colour"]) });
      expect(await ask("book", { ...booking, reason })).toMatchObject({ ok: false });
    }
    expect((await supabase.db.query("select 1 from appointments")).rows).toHaveLength(0);

    // Open until 17:00, so two hours can start at 15:00 at the latest.
    const { freeTimes } = await ask("times", { date: day, reason: "Hair colour" });
    expect(freeTimes.at(-1)).toBe("15:00");
    const { appointmentId } = await ask("book", { ...booking, reason: "hair colour - brown" });
    expect(await ask("move", { appointmentId, date: day, time: "16:00" })).toMatchObject({ ok: false });
    expect(await ask("move", { appointmentId, date: day, time: "13:00" })).toMatchObject({ ok: true });
    const { rows } = await supabase.db.query("select reason, service_id is not null as linked, extract(epoch from end_at - start_at)::int / 60 as minutes from appointments");
    expect(rows).toEqual([{ reason: "hair colour - brown", linked: true, minutes: 120 }]);
  });

  it("takes a clinic's type from its name until one is chosen", async () => {
    await supabase.db.query("update businesses set category = null, name = 'ABC Clinic' where id = $1", [BUSINESS.id]);
    expect(await ask("book", booking)).toMatchObject({ ok: true });
  });

  it("cannot reach another business's appointments, and limits how many one patient holds", async () => {
    await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'other' where id = $1", [OTHER_BUSINESS.id]);
    const { appointmentId } = await ask("book", booking);
    expect(await ask("cancel", { appointmentId }, { instance: "other" })).toMatchObject({ ok: false });
    for (const time of ["11:00", "11:30", "12:00", "12:30"]) expect(await ask("book", { ...booking, time })).toMatchObject({ ok: true });
    expect(await ask("book", { ...booking, time: "13:00" })).toMatchObject({ ok: false, message: expect.stringContaining("5 upcoming") });
  });

  it("changes nothing when the database is unavailable", async () => {
    supabase.failingTables.add("business_hours");
    expect(await ask("book", booking)).toMatchObject({ status: 503, ok: false });
  });
});

describe("POST /api/public/password-reset", () => {
  const ask = async (email: string, ip = "203.0.113.1") => {
    const response = await requestPasswordReset(new Request("http://localhost/", { method: "POST", headers: { "x-real-ip": ip }, body: JSON.stringify({ email }) }));
    const answer = { status: response.status, body: await response.json() };
    await Promise.all(afterResponse.splice(0).map((task) => task()));
    return answer;
  };

  it("gives the same answer whether or not the login exists, and emails only real ones", async () => {
    const real = await ask(` ${OWNER.email.toUpperCase()} `);
    const unknown = await ask("stranger@example.com");
    expect(real).toEqual({ status: 200, body: { ok: true } });
    expect(unknown).toEqual(real);
    expect(accountEmail).toHaveBeenCalledExactlyOnceWith(OWNER.email, expect.objectContaining({ kind: "reset" }));
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("cannot be used to flood an inbox, or to try many addresses", async () => {
    for (let i = 0; i < 5; i += 1) expect((await ask(OWNER.email, `203.0.113.${i}`)).status).toBe(200);
    expect(accountEmail).toHaveBeenCalledTimes(3);
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await ask(`user${i}@example.com`, "198.51.100.1")).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("rejects something that is not an email address", async () => {
    expect((await ask("nope")).status).toBe(400);
  });
});

describe("GET /api/cron/appointment-reminders", () => {
  const run = (secret = "cron-secret") =>
    sendReminders(new Request("http://localhost/", { headers: { authorization: `Bearer ${secret}` } }));

  /** Inserts an appointment directly, without the booking rules, so times can be anything. */
  async function insertUpcoming({ startsInHours, bookedHoursAgo }: { startsInHours: number; bookedHoursAgo: number }) {
    await supabase.db.exec("alter table appointments disable trigger validate_appointment_booking_trigger");
    try {
      const { rows } = await supabase.db.query<{ id: string }>(
        `insert into appointments (business_id, service_id, customer_name, customer_email, start_at, end_at, created_at)
         values ($1, $2, 'Asha', 'asha@example.com', now() + $3 * interval '1 hour', now() + ($3 + 0.5) * interval '1 hour', now() - $4 * interval '1 hour')
         returning id`,
        [BUSINESS.id, SERVICE.id, startsInHours, bookedHoursAgo],
      );
      return rows[0].id;
    } finally {
      await supabase.db.exec("alter table appointments enable trigger validate_appointment_booking_trigger");
    }
  }
  const insertDueAppointment = () => insertUpcoming({ startsInHours: 23.5, bookedHoursAgo: 48 });

  it("rejects a wrong or unset secret", async () => {
    expect((await run("wrong")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await run("")).status).toBe(401);
  });

  it("accepts the database's own secret, and nothing close to it", async () => {
    const { rows } = await supabase.db.query<{ decrypted_secret: string }>("select decrypted_secret from vault.decrypted_secrets");
    const secret = rows[0].decrypted_secret;
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect((await run(secret)).status).toBe(200);
    expect((await run("0".repeat(64))).status).toBe(401);
    expect((await run(secret.slice(0, 63))).status).toBe(401);
  });

  it("agrees with the database about when a reminder is due", async () => {
    const databaseCalls = async () => {
      await supabase.db.exec("delete from net.requests; select public.call_due_appointment_reminders()");
      return (await supabase.db.query<{ url: string; headers: { Authorization: string } }>("select * from net.requests")).rows;
    };
    // Too early, already started, booked too late, and cancelled: neither side acts.
    await insertUpcoming({ startsInHours: 25, bookedHoursAgo: 48 });
    await insertUpcoming({ startsInHours: -1, bookedHoursAgo: 48 });
    await insertUpcoming({ startsInHours: 5, bookedHoursAgo: 1 });
    const cancelled = await insertUpcoming({ startsInHours: 10, bookedHoursAgo: 48 });
    await supabase.db.query("update appointments set status = 'cancelled' where id = $1", [cancelled]);
    expect(await databaseCalls()).toEqual([]);
    expect(await (await run()).json()).toMatchObject({ sent: 0 });

    await insertDueAppointment();
    const [call] = await databaseCalls();
    expect(call.url).toMatch(/^https:\/\/.+\/api\/cron\/appointment-reminders$/);
    expect(await (await run(call.headers.Authorization.replace("Bearer ", ""))).json()).toMatchObject({ sent: 1 });
    expect(await databaseCalls()).toEqual([]);
  });

  it("sends each due reminder once", async () => {
    await insertDueAppointment();
    expect(await (await run()).json()).toMatchObject({ sent: 1 });
    expect(await (await run()).json()).toMatchObject({ sent: 0, skipped: 1 });
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it("catches up when the scheduler ran many hours late", async () => {
    await insertUpcoming({ startsInHours: 13, bookedHoursAgo: 48 });
    expect(await (await run()).json()).toMatchObject({ sent: 1 });
  });

  it("does not send a reminder before it is due or after the appointment starts", async () => {
    await insertUpcoming({ startsInHours: 25, bookedHoursAgo: 48 });
    await insertUpcoming({ startsInHours: -1, bookedHoursAgo: 48 });
    expect(await (await run()).json()).toMatchObject({ sent: 0 });
  });

  it("does not remind customers who booked after the reminder was due", async () => {
    await insertUpcoming({ startsInHours: 5, bookedHoursAgo: 1 });
    expect(await (await run()).json()).toMatchObject({ sent: 0, skipped: 1 });
  });

  it("does not repeat a reminder when the business changes its reminder time", async () => {
    await insertDueAppointment();
    await run();
    await supabase.db.query("insert into business_notification_settings (business_id, reminder_hours) values ($1, 48)", [BUSINESS.id]);
    expect(await (await run()).json()).toMatchObject({ sent: 0, skipped: 1 });
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it("sends a new reminder after an appointment is moved", async () => {
    const id = await insertDueAppointment();
    expect(await (await run()).json()).toMatchObject({ sent: 1 });

    const move = (startAt: string) =>
      changeBooking(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ action: "reschedule", startAt }) }), { params: Promise.resolve({ token: createManageToken(id) }) });
    const reminders = async () => (await supabase.db.query("select 1 from notification_logs where appointment_id = $1", [id])).rows.length;

    // Far enough ahead for its own reminder: the old one no longer counts.
    expect((await move(indiaTime(day, "10:00"))).status).toBe(200);
    expect(await reminders()).toBe(0);

    // Already inside the reminder window: the change email is enough.
    await supabase.db.query("insert into business_notification_settings (business_id, reminder_hours) values ($1, 72)", [BUSINESS.id]);
    expect((await move(indiaTime(indiaDate(2), "10:00"))).status).toBe(200);
    expect(await reminders()).toBe(1);
  });

  it("retries a reminder that failed to send", async () => {
    await insertDueAppointment();
    sendEmail.mockResolvedValueOnce({ sent: false, skipped: false });
    expect(await (await run()).json()).toMatchObject({ sent: 0 });
    expect(await (await run()).json()).toMatchObject({ sent: 1 });
  });

  it("respects the business's reminder setting", async () => {
    await insertDueAppointment();
    await supabase.db.query("insert into business_notification_settings (business_id, email_reminders) values ($1, false)", [BUSINESS.id]);
    expect(await (await run()).json()).toMatchObject({ sent: 0, disabled: 1 });
  });
});

describe("a business with several doctors", () => {
  const params = { params: Promise.resolve({ id: BUSINESS.id }) };
  const send = (body: unknown, method = "POST") => new Request("http://localhost/", { method, body: JSON.stringify(body) });
  const memberParams = (staffId: string, id = BUSINESS.id) => ({ params: Promise.resolve({ id, staffId }) });
  const add = async (name: string) => (await (await addStaff(send({ name }), params)).json()) as { staff: { id: string }; assigned: number };
  const book = async (staffId?: string, time = "10:00") => {
    const start = indiaTime(day, time);
    const response = await createBooking(send({ slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Asha", customerPhone: "9876543210", startAt: start, endAt: new Date(Date.parse(start) + 30 * 60_000).toISOString(), staffId }));
    return { status: response.status, ...(await response.json()) };
  };
  const times = async (staffId = "", date = day): Promise<string[]> => {
    const response = await getAvailability(new Request(`http://localhost/?slug=${BUSINESS.slug}&date=${date}&serviceId=${SERVICE.id}&staffId=${staffId}`));
    const { slots } = await response.json();
    expect(Object.keys(slots[0] ?? { label: 1, value: 1 }).sort()).toEqual(["label", "value"]);
    return slots.map((slot: { value: string }) => slot.value);
  };
  const ten = new Date(indiaTime(day, "10:00")).toISOString();
  let asha = "";
  let ravi = "";

  beforeEach(async () => {
    await signIn(OWNER);
    asha = (await add("Dr Asha Rao")).staff.id;
    ravi = (await add("Dr Ravi")).staff.id;
  });

  it("lets two people be booked at once, but never one person twice", async () => {
    expect(await book(asha)).toMatchObject({ status: 201, staffName: "Dr Asha Rao" });
    expect((await book(asha)).status).toBe(409);
    expect(await times(asha)).not.toContain(ten);
    expect(await times()).toContain(ten);
    expect(await book()).toMatchObject({ status: 201, staffName: "Dr Ravi" });
    expect((await book()).status).toBe(409);
    expect(await times()).not.toContain(ten);
  });

  it("gives simultaneous bookings with anyone to different people", async () => {
    const results = await Promise.all([book(), book(), book()]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 201, 409]);
    expect(results.map((result) => result.staffName).filter(Boolean).sort()).toEqual(["Dr Asha Rao", "Dr Ravi"]);
  });

  it("follows each person's own hours and blocked time", async () => {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    const save = (hours: unknown) => changeStaff(send({ name: "Dr Asha Rao", role: "Dentist", hours }, "PATCH"), memberParams(asha));
    expect((await save([{ dayOfWeek: weekday, startTime: "08:00", endTime: "11:00" }])).status).toBe(200);
    const own = await times(asha);
    expect([own[0], own.at(-1)]).toEqual([indiaTime(day, "09:00"), indiaTime(day, "10:30")]);
    expect((await book(asha, "14:00")).status).toBe(409);
    expect((await save([])).status).toBe(400);
    expect((await save(null)).status).toBe(200);
    expect(await times(asha)).toContain(indiaTime(day, "14:00"));

    const block = await blockTime(send({ startAt: ten, endAt: indiaTime(day, "10:30"), staffId: ravi }), params);
    expect(block.status).toBe(201);
    expect(await times(ravi)).not.toContain(ten);
    expect(await times(asha)).toContain(ten);
    expect((await book(ravi)).status).toBe(409);
  });

  it("lets the owner book and move between people", async () => {
    const add = (staffId?: string) => addAppointment(send({ customerName: "Asha", serviceId: SERVICE.id, startAt: ten, staffId }), params);
    expect(await (await add()).json()).toMatchObject({ error: "Choose who the appointment is with" });
    const { appointment } = await (await add(asha)).json();
    const { appointment: other } = await (await add(ravi)).json();
    const change = (id: string, body: object) => updateAppointment(send(body, "PATCH"), { params: Promise.resolve({ id: BUSINESS.id, appointmentId: id }) });
    expect((await change(appointment.id, { staff_id: ravi })).status).toBe(400);
    expect((await change(other.id, { status: "cancelled" })).status).toBe(200);
    expect(await (await change(appointment.id, { staff_id: ravi })).json()).toMatchObject({ appointment: { staff_id: ravi } });
  });

  it("gives existing bookings to the first person added", async () => {
    await supabase.db.query("delete from staff where business_id = $1", [BUSINESS.id]);
    await insertAppointment();
    expect((await add("Dr New")).assigned).toBe(1);
    expect((await add("Dr Second")).assigned).toBe(0);
  });

  it("keeps the name of people with bookings, and keeps other owners out", async () => {
    await book(asha);
    expect((await deleteStaff(send({}, "DELETE"), memberParams(asha))).status).toBe(409);
    expect((await deleteStaff(send({}, "DELETE"), memberParams(ravi))).status).toBe(200);
    expect((await changeStaff(send({ isActive: false }, "PATCH"), memberParams(asha))).status).toBe(200);
    // Back to one shared calendar, where that booking still counts.
    expect(await times()).not.toContain(ten);
    expect((await book(asha, "12:00")).status).toBe(400);
    expect((await book(undefined, "12:00")).status).toBe(201);

    await signIn(OTHER_OWNER);
    expect((await changeStaff(send({ isActive: true }, "PATCH"), memberParams(asha))).status).toBe(404);
    expect((await changeStaff(send({ isActive: true }, "PATCH"), memberParams(asha, OTHER_BUSINESS.id))).status).toBe(404);
  });

  it("moves a customer's booking with the same person, or anyone once that person has left", async () => {
    const { appointment } = await book(asha);
    const move = async (time: string) => (await changeBooking(send({ action: "reschedule", startAt: indiaTime(day, time) }), { params: Promise.resolve({ token: createManageToken(appointment.id) }) })).json();
    expect(await move("11:00")).toMatchObject({ staffName: "Dr Asha Rao", serviceName: `${SERVICE.name} with Dr Asha Rao` });
    await changeStaff(send({ isActive: false }, "PATCH"), memberParams(asha));
    expect(await move("12:00")).toMatchObject({ staffName: "Dr Ravi" });
  });

  it("lets WhatsApp customers choose", async () => {
    await signIn(ADMIN);
    const { key } = await (await createBotKey()).json();
    await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'asha-clinic' where id = $1", [BUSINESS.id]);
    const ask = async (action: string, body: object = {}, phone = "919876543210") => (await askBot(new Request("http://localhost/", {
      method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ action, instance: "asha-clinic", customerPhone: phone, ...body }),
    }))).json();
    expect((await ask("business")).bookingGuide).toContain("Dr Asha Rao; Dr Ravi");
    const booking = { date: day, time: "10:00", name: "Meena", reason: "Toothache with Dr Asha" };
    expect(await ask("times", booking)).toMatchObject({ with: "Dr Asha Rao" });
    expect(await ask("book", booking)).toMatchObject({ ok: true, message: `Booked at ${BUSINESS.name} with Dr Asha Rao` });
    expect(await ask("book", booking, "918888877777")).toMatchObject({ ok: false, message: expect.stringContaining("with Dr Asha Rao") });
    expect(await ask("book", { ...booking, reason: "Toothache" }, "918888877777")).toMatchObject({ ok: true, message: expect.stringContaining("Dr Ravi") });
    const { appointments } = await ask("list");
    expect(appointments).toMatchObject([{ reason: "Toothache", with: "Dr Asha Rao" }]);
    expect(await ask("move", { appointmentId: appointments[0].appointmentId, date: day, time: "11:00" })).toMatchObject({ ok: true, message: "Changed. It is with Dr Asha Rao" });
  });

  describe("with the owner's name", () => {
    let ask: (action: string, body?: object, phone?: string) => Promise<Record<string, unknown> & { appointments?: Record<string, string>[] }>;
    const hours = (from: string, to: string) => [{ dayOfWeek: new Date(`${day}T00:00:00Z`).getUTCDay(), startTime: from, endTime: to }];
    const wish = { date: day, time: "10:00", name: "Meena", reason: "Toothache" };
    const who = async () => (await supabase.db.query<{ name: string; start_at: Date }>("select s.name, a.start_at from appointments a join staff s on s.id = a.staff_id where a.status = 'confirmed'")).rows;

    beforeEach(async () => {
      await signIn(ADMIN);
      const { key } = await (await createBotKey()).json();
      await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'asha-clinic' where id = $1", [BUSINESS.id]);
      await signIn(OWNER);
      const profile = await updateProfile(send({ name: BUSINESS.name, ownerName: "Dr Gajanan", category: "Clinic", timezone: "Asia/Kolkata" }, "PATCH"), params);
      expect(await profile.json()).toMatchObject({ business: { owner_name: "Dr Gajanan" } });
      ask = async (action, body = {}, phone = "919876543210") => (await askBot(new Request("http://localhost/", {
        method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ action, instance: "asha-clinic", customerPhone: phone, ...body }),
      }))).json();
    });

    it("books the owner unless someone else is named, and says who else is free", async () => {
      const { bookingGuide } = await ask("business");
      expect(bookingGuide).toMatch(/Dr Gajanan; Dr Asha Rao; Dr Ravi.+the appointment is with Dr Gajanan\./);
      expect(await ask("times", wish)).toMatchObject({ with: "Dr Gajanan", otherPeople: [{ name: "Dr Asha Rao", freeTimes: expect.arrayContaining(["10:00"]) }, { name: "Dr Ravi" }] });
      const booked = await ask("book", wish);
      expect(booked).toMatchObject({ ok: true, say: expect.stringContaining("What: Toothache with Dr Gajanan") });
      expect(await ask("book", wish, "918888877777")).toMatchObject({ ok: false, message: expect.stringMatching(/not free with Dr Gajanan.+free again from 10:30 AM.+Free at 10:00 AM: Dr Asha Rao, Dr Ravi/), freeAtThatTime: ["Dr Asha Rao", "Dr Ravi"] });
      expect(await ask("book", { ...wish, reason: "Toothache with anyone" }, "918888877777")).toMatchObject({ ok: true, message: expect.stringMatching(/Dr Asha Rao|Dr Ravi/) });
    });

    it("says from when the owner is free", async () => {
      const { rows } = await supabase.db.query<{ id: string }>("select id from staff where is_owner");
      await changeStaff(send({ name: "Dr Gajanan", hours: hours("16:00", "17:00") }, "PATCH"), memberParams(rows[0].id));
      expect(await ask("book", wish)).toMatchObject({ ok: false, message: expect.stringContaining("Dr Gajanan is free again from 4:00 PM") });
    });

    it.each(["with Dr Ravi", "Ravi", "Toothache with Ravi"])("changes only the person when asked with %j, even at short notice", async (reason) => {
      await ask("book", { ...wish, reason: "Toothache with Dr Asha" });
      await supabase.db.query("update business_booking_settings set cancellation_notice_hours = 168 where business_id = $1", [BUSINESS.id]);
      const { appointments, toChangeThePerson } = await ask("list");
      expect(toChangeThePerson).toContain("Dr Ravi");
      const { appointmentId, currentDate: date, currentTime: time } = appointments![0];
      // Without a name, it says how instead of calling its own time taken.
      expect(await ask("move", { appointmentId, date, time })).toMatchObject({ ok: false, message: expect.stringMatching(/already at that time with Dr Asha Rao.+"with <full name>"/) });
      expect(await ask("move", { appointmentId, date, time, reason })).toMatchObject({ ok: true, say: expect.stringMatching(/has been updated[^]+with Dr Ravi/) });
      expect(await who()).toEqual([{ name: "Dr Ravi", start_at: new Date(ten) }]);
      // Another time still needs notice.
      expect(await ask("move", { appointmentId, date, time: "12:00" })).toMatchObject({ ok: false, message: expect.stringContaining("too close") });
    });

    it("moves an unevenly timed booking to someone else, but not to someone busy", async () => {
      const startAt = indiaTime(day, "10:10");
      const { appointment } = await (await addAppointment(send({ customerName: "Meena", customerPhone: "9876543210", serviceId: SERVICE.id, startAt, staffId: asha }), params)).json();
      const change = () => ask("move", { appointmentId: appointment.id, date: day, time: "10:10", reason: "with Dr Ravi" });
      await ask("book", { ...wish, reason: "Toothache with Dr Ravi" }, "918888877777");
      expect(await change()).toMatchObject({ ok: false, message: expect.stringContaining("not free with Dr Ravi") });
      await supabase.db.query("update appointments set status = 'cancelled' where id <> $1", [appointment.id]);
      expect(await change()).toMatchObject({ ok: true });
    });

    it("does not book again when the customer only wants another person", async () => {
      await ask("book", wish);
      expect(await ask("book", { ...wish, reason: "Toothache with Ravi" })).toMatchObject({ ok: false, message: expect.stringContaining('the reason "with Dr Ravi"') });
      expect(await who()).toHaveLength(1);
    });

    it("keeps the owner in the team: renamed with the profile, hidden but never deleted", async () => {
      const { rows } = await supabase.db.query<{ id: string }>("select id from staff where is_owner");
      expect((await deleteStaff(send({}, "DELETE"), memberParams(rows[0].id))).status).toBe(409);
      expect((await changeStaff(send({ name: "Dr G Shinde", hours: null }, "PATCH"), memberParams(rows[0].id))).status).toBe(200);
      expect((await supabase.db.query("select owner_name from businesses where id = $1", [BUSINESS.id])).rows).toEqual([{ owner_name: "Dr G Shinde" }]);
      await changeStaff(send({ isActive: false }, "PATCH"), memberParams(rows[0].id));
      expect((await ask("business")).bookingGuide).not.toContain("Shinde");
      expect((await updateProfile(send({ name: BUSINESS.name, ownerName: " " }, "PATCH"), params)).status).toBe(400);
    });
  });
});

describe("my day", () => {
  const DOCTOR = { id: "", email: "ravi@example.com", password: "ravi-password" };
  const send = (body: unknown, method = "POST") => new Request("http://localhost/", { method, body: JSON.stringify(body) });
  const params = { params: Promise.resolve({ id: BUSINESS.id }) };
  const of = (staffId: string) => ({ params: Promise.resolve({ staffId }) });
  let ravi = "";
  let asha = "";

  /** A visit of half an hour with Dr Ravi. */
  const visit = async (time: string, name = time, staffId = ravi) => (await supabase.db.query<{ id: string }>(
    "insert into appointments (business_id, service_id, staff_id, customer_name, customer_phone, customer_email, start_at, end_at) values ($1, $2, $3, $4, '9876543210', 'a@example.com', $5, $5::timestamptz + interval '30 minutes') returning id",
    [BUSINESS.id, SERVICE.id, staffId, name, indiaTime(day, time)])).rows[0].id;
  const times = async () => (await supabase.db.query<{ customer_name: string; start_at: Date; staff_id: string; awaiting_reply: boolean }>("select customer_name, start_at, staff_id, awaiting_reply from appointments order by customer_name")).rows
    .map((row) => `${row.customer_name} at ${new Date(row.start_at.getTime() + 5.5 * 3_600_000).toISOString().slice(row.start_at.toISOString() >= indiaTime(day, "23:59") ? 5 : 11, 16)}${row.staff_id === asha ? " with Asha" : ""}${row.awaiting_reply ? "?" : ""}`);
  const rest = async (body: object, staffId = ravi) => { const response = await takeBreak(send({ minutes: 30, startAt: indiaTime(day, "13:00"), ...body }), of(staffId)); return { status: response.status, ...(await response.json()) }; };
  type Change = { id: string; from: string; to: string; staffId: string };
  const confirm = async (body: object = {}) => {
    const { plan } = await rest(body);
    return rest({ ...body, plan: plan.changes.map((change: Change) => [change.id, change.from, change.to, change.staffId]) });
  };

  beforeEach(async () => {
    await signIn(OWNER);
    const add = async (name: string) => (await (await addStaff(send({ name }), params)).json()).staff.id;
    asha = await add("Dr Asha");
    ravi = await add("Dr Ravi");
    const login = await giveLogin(send({ email: "Ravi@Example.com" }), { params: Promise.resolve({ id: BUSINESS.id, staffId: ravi }) });
    expect(await login.json()).toEqual({ loginEmail: DOCTOR.email, emailSent: true });
    const [address, email] = accountEmail.mock.lastCall!;
    expect([address, email.kind]).toEqual([DOCTOR.email, "staff-invite"]);
    const client = await createClient();
    await client.auth.verifyOtp({ token_hash: new URLSearchParams(email.url.split("#")[1]).get("token")!, type: "invite" });
    await client.auth.updateUser({ password: DOCTOR.password });
  });

  it("shows staff only their own queue", async () => {
    await visit("10:00", "Mine");
    await visit("10:00", "Hers", asha);
    const get = (staffId: string) => getMyDay(new Request(`http://localhost/?date=${day}`), of(staffId));
    expect((await (await get(ravi)).json()).visits).toMatchObject([{ name: "Mine", what: SERVICE.name, state: "waiting" }]);
    expect((await get(asha)).status).toBe(404);
    expect((await listAppointments(new Request("http://localhost/"), params)).status).toBe(404);
    // Nor through the database itself.
    const { rows: [{ user_id }] } = await supabase.db.query<{ user_id: string }>("select user_id from staff where id = $1", [ravi]);
    for (const table of ["appointments", "staff", "businesses"]) {
      const { rows } = await queryAs(supabase.db, { role: "authenticated", userId: user_id }, `select * from ${table}`);
      expect(rows).toEqual([]);
    }
    await signIn(OTHER_OWNER);
    expect((await get(ravi)).status).toBe(404);
    await signIn(OWNER);
    expect((await get(ravi)).status).toBe(200);
    await removeLogin(send({}, "DELETE"), { params: Promise.resolve({ id: BUSINESS.id, staffId: ravi }) });
    await signIn(DOCTOR);
    expect((await get(ravi)).status).toBe(404);
  });

  it("lets only the server link logins", async () => {
    await expect(queryAs(supabase.db, { role: "authenticated", userId: OWNER.id }, "update staff set user_id = $1", [OTHER_OWNER.id])).rejects.toThrow(/permission denied/);
    await signIn(OTHER_OWNER);
    expect((await giveLogin(send({ email: "x@example.com" }), { params: Promise.resolve({ id: OTHER_BUSINESS.id, staffId: ravi }) })).status).toBe(404);
  });

  it("starts, finishes and undoes visits", async () => {
    const id = await visit("10:00");
    const act = async (action: string, staffId = ravi) => (await changeVisit(send({ action }, "PATCH"), { params: Promise.resolve({ staffId, visitId: id }) })).status;
    const state = async () => (await (await getMyDay(new Request(`http://localhost/?date=${day}`), of(ravi))).json()).visits[0].state;
    expect(await act("start")).toBe(200);
    expect(await state()).toBe("now");
    expect(await act("missed")).toBe(200);
    expect(await state()).toBe("missed");
    expect(await act("start")).toBe(409);
    expect(await act("undo")).toBe(200);
    expect(await state()).toBe("waiting");
    expect(await act("done", asha)).toBe(404);
    expect(await act("delete")).toBe(400);
  });

  it("moves the visits a break delays, tells small delays and asks about long ones", async () => {
    for (const time of ["12:30", "13:00", "13:30", "14:30"]) await visit(time);
    const { plan } = await rest({});
    expect(plan.changes).toMatchObject([{ name: "13:00", ask: false, colleagues: [{ name: "Dr Asha" }] }, { name: "13:30", ask: false }]);
    expect(await times()).toEqual(["12:30 at 12:30", "13:00 at 13:00", "13:30 at 13:30", "14:30 at 14:30"]);
    expect(await confirm()).toMatchObject({ status: 201, notReached: [] });
    expect(await times()).toEqual(["12:30 at 12:30", "13:00 at 13:30", "13:30 at 14:00", "14:30 at 14:30"]);
    expect(sendEmail.mock.calls.map(([email]) => [email.customerName, email.status])).toEqual([["13:00", "delayed"], ["13:30", "delayed"]]);
    // The break itself cannot be booked.
    expect((await supabase.db.query("select staff_id, reason from business_time_blocks")).rows).toEqual([{ staff_id: ravi, reason: "Break" }]);

    sendEmail.mockClear();
    expect(await confirm({ startAt: indiaTime(day, "13:30"), minutes: 60 })).toMatchObject({ status: 201 });
    expect(await times()).toEqual(["12:30 at 12:30", "13:00 at 14:30?", "13:30 at 15:00?", "14:30 at 15:30?"]);
    expect(sendEmail.mock.calls.every(([email]) => email.status === "asking")).toBe(true);
  });

  it("gives a visit to a colleague, which spares the others", async () => {
    const id = await visit("13:00");
    await visit("13:30");
    expect(await confirm({ give: { [id]: asha } })).toMatchObject({ status: 201 });
    expect(await times()).toEqual(["13:00 at 13:00 with Asha", "13:30 at 13:30"]);
    expect(sendEmail.mock.calls.map(([email]) => [email.serviceName, email.status])).toEqual([[`${SERVICE.name} with Dr Asha`, "updated"]]);
  });

  it("holds a time on another day for visits that no longer fit", async () => {
    await visit("16:00");
    await visit("16:30");
    expect(await confirm({ startAt: indiaTime(day, "16:00") })).toMatchObject({ status: 201 });
    expect(await times()).toEqual(["16:00 at 16:30", `16:30 at ${indiaDate(4).slice(5)}T09:00?`]);
  });

  it("saves nothing when bookings changed since the plan was shown", async () => {
    await visit("13:00");
    const { plan } = await rest({});
    await visit("13:30");
    const result = await rest({ plan: plan.changes.map((change: Change) => [change.id, change.from, change.to, change.staffId]) });
    expect(result).toMatchObject({ status: 409, error: expect.stringContaining("just changed") });
    expect(result.plan.changes).toHaveLength(2);
    expect(await times()).toEqual(["13:00 at 13:00", "13:30 at 13:30"]);
    expect((await supabase.db.query("select 1 from business_time_blocks")).rows).toEqual([]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("lets customers agree to the new time or change it without notice", async () => {
    const id = await visit("13:00");
    await confirm({ minutes: 60 });
    await supabase.db.query("update business_booking_settings set cancellation_notice_hours = 168");
    const answer = async (body: object) => { const response = await changeBooking(send(body), { params: Promise.resolve({ token: createManageToken(id) }) }); return response.status; };
    expect(await times()).toEqual(["13:00 at 14:00?"]);
    expect(await answer({ action: "agree" })).toBe(200);
    expect(await times()).toEqual(["13:00 at 14:00"]);
    expect(await answer({ action: "agree" })).toBe(409);
    expect(await answer({ action: "reschedule", startAt: indiaTime(day, "15:00") })).toBe(200);
    // Now it is their own choice again, so the usual notice applies.
    expect(await answer({ action: "reschedule", startAt: indiaTime(day, "16:00") })).toBe(409);
  });

  it("takes a yes on WhatsApp", async () => {
    await visit("13:00");
    await confirm({ minutes: 60 });
    await signIn(ADMIN);
    const { key } = await (await createBotKey()).json();
    await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'asha-clinic' where id = $1", [BUSINESS.id]);
    const ask = async (action: string, body: object = {}) => (await askBot(new Request("http://localhost/", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ action, instance: "asha-clinic", customerPhone: "919876543210", ...body }) }))).json();
    const { appointments: [item] } = await ask("list");
    expect(item).toMatchObject({ currentTime: "14:00", waitsForAnswer: expect.stringContaining('use "move"') });
    expect(await ask("move", { appointmentId: item.appointmentId, date: item.currentDate, time: item.currentTime })).toMatchObject({ ok: true, say: expect.stringContaining("is confirmed") });
    expect(await times()).toEqual(["13:00 at 14:00"]);
  });

  it("tells customers of the next two hours about a delay, and leaves bookings alone", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(indiaTime(day, "09:50")) });
    try {
      await signIn(DOCTOR);
      for (const time of ["10:00", "10:30", "11:30", "15:00"]) await visit(time);
      const late = async (minutes: number) => (await runLate(send({ minutes }), of(ravi))).json();
      expect(await late(20)).toEqual({ told: 2, notReached: [] });
      expect(sendEmail.mock.calls.map(([email]) => [email.customerName, email.status, email.startAt])).toEqual([
        ["10:00", "late", new Date(indiaTime(day, "10:20")).toISOString()], ["10:30", "late", new Date(indiaTime(day, "10:50")).toISOString()],
      ]);
      expect(await times()).toEqual(["10:00 at 10:00", "10:30 at 10:30", "11:30 at 11:30", "15:00 at 15:00"]);
      expect(await late(17)).toMatchObject({ error: expect.any(String) });
      sendEmail.mockResolvedValue({ sent: false, skipped: false });
      expect(await late(10)).toMatchObject({ told: 0, notReached: [{ name: "10:00", phone: "9876543210" }, { name: "10:30" }] });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the admin dashboard", () => {
  it("counts clients and bookings, and keeps payment details from owners", async () => {
    await insertAppointment();
    await signIn(ADMIN);
    const clients = await loadClients();
    expect(clients.find((client) => client.id === BUSINESS.id)).toMatchObject({ bookings30: 1, bookingsTotal: 1, ownerEmail: OWNER.email, paidUntil: null });
    const overview = await loadOverview();
    expect(overview.months).toHaveLength(6);
    expect(overview.months.at(-1)).toMatchObject({ clients: 2, bookings: 1, enquiries: 0 });

    const save = async (body: object) => (await setBusinessActive(new Request("http://localhost/", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: BUSINESS.id }) })).status;
    expect(await save({ account: { paidUntil: "2027-01-31", note: "Pays by UPI" } })).toBe(200);
    expect(await save({ account: { paidUntil: "soon" } })).toBe(400);
    expect(await save({ profile: { name: "Asha Dental Care", ownerName: "Dr Meera", category: "Dental clinic", phone: "" } })).toBe(200);
    expect(await save({ profile: { name: "" } })).toBe(400);
    expect((await supabase.db.query("select paid_until::text, note from client_accounts")).rows).toEqual([{ paid_until: "2027-01-31", note: "Pays by UPI" }]);
    expect((await supabase.db.query("select name, is_owner from staff where business_id = $1", [BUSINESS.id])).rows).toEqual([{ name: "Dr Meera", is_owner: true }]);

    for (const role of ["anon", "authenticated"]) {
      await expect(queryAs(supabase.db, { role, userId: OWNER.id }, "select * from client_accounts")).rejects.toThrow(/permission denied/);
      await expect(queryAs(supabase.db, { role, userId: OWNER.id }, "select admin_overview()")).rejects.toThrow(/permission denied/);
      await expect(queryAs(supabase.db, { role, userId: OWNER.id }, "select apply_day_shift($1, now(), now() + interval '1 hour', 'x', '[]')", [BUSINESS.id])).rejects.toThrow(/permission denied/);
    }
    await signIn(OWNER);
    expect(await save({ account: { note: "x" } })).toBe(404);
  });
});
