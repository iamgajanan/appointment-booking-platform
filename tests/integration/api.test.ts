import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANON_KEY, BUSINESS, INACTIVE_SERVICE, indiaDate, indiaTime, OTHER_BUSINESS, OTHER_OWNER, OTHER_SERVICE, OWNER, seed, SERVICE, SERVICE_ROLE_KEY,
} from "../support/fixtures.mjs";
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
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn(async () => true) }));

import * as Sentry from "@sentry/nextjs";
import { PATCH as updateAppointment } from "@/app/api/businesses/[id]/appointments/[appointmentId]/route";
import { DELETE as removeClosure } from "@/app/api/businesses/[id]/closures/[closureId]/route";
import { POST as addClosure } from "@/app/api/businesses/[id]/closures/route";
import { PUT as saveHours } from "@/app/api/businesses/[id]/hours/route";
import { GET as listAppointments } from "@/app/api/businesses/[id]/appointments/route";
import { POST as createBusiness } from "@/app/api/businesses/route";
import { GET as sendReminders } from "@/app/api/cron/appointment-reminders/route";
import { POST as createBooking } from "@/app/api/public/appointments/route";
import { GET as getAvailability } from "@/app/api/public/availability/route";
import { POST as changeBooking } from "@/app/api/public/manage/[token]/route";
import { createManageToken, readManageToken } from "@/lib/booking/manage-link";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";

let supabase: Awaited<ReturnType<typeof startSupabaseServer>>;
const sendEmail = vi.mocked(sendAppointmentEmail);
const sendOwnerEmail = vi.mocked(sendOwnerChangeEmail);
const day = indiaDate(3);

beforeAll(async () => { supabase = await startSupabaseServer(); });
afterAll(() => supabase.close());
beforeEach(async () => {
  await seed(supabase.db);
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
    expect((await createBusiness(new Request("http://localhost/", { method: "POST", body: "{}" }))).status).toBe(401);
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

  it("create a business with its booking settings", async () => {
    await signIn(OWNER);
    const response = await createBusiness(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ name: "New Clinic" }) }));
    expect(response.status).toBe(201);
    const { business } = await response.json();
    expect(business.slug).toMatch(/^new-clinic-[0-9a-f]{5}$/);
    const { rows } = await supabase.db.query("select 1 from business_booking_settings where business_id = $1", [business.id]);
    expect(rows).toHaveLength(1);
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
