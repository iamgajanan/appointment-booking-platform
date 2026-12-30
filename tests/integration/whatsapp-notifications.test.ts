import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { POST as askBot } from "@/app/api/bot/whatsapp/route";
import { PATCH as changeByOwner } from "@/app/api/businesses/[id]/appointments/[appointmentId]/route";
import { POST as addByOwner } from "@/app/api/businesses/[id]/appointments/route";
import { GET as sendReminders } from "@/app/api/cron/appointment-reminders/route";
import { POST as createBooking } from "@/app/api/public/appointments/route";
import { POST as changeBooking } from "@/app/api/public/manage/[token]/route";
import { createManageToken } from "@/lib/booking/manage-link";
import { sendAppointmentEmail } from "@/lib/notifications/email";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createBotKey } from "@/lib/whatsapp/bot-key";
import { startEvolutionServer } from "../support/evolution-server.mjs";
import { ANON_KEY, BUSINESS, EVOLUTION_KEY, indiaDate, indiaTime, OWNER, seed, SERVICE, SERVICE_ROLE_KEY } from "../support/fixtures.mjs";
import { startSupabaseServer } from "../support/supabase-server.mjs";

const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...cookieJar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => cookieJar.set(name, value),
  }),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn() }));
vi.mock("@/lib/notifications/email", () => ({ sendAppointmentEmail: vi.fn(), sendOwnerChangeEmail: vi.fn() }));
const sendEmail = vi.mocked(sendAppointmentEmail);

const day = indiaDate(7);
let supabase: Awaited<ReturnType<typeof startSupabaseServer>>;
let evolution: Awaited<ReturnType<typeof startEvolutionServer>>;
beforeAll(async () => { [supabase, evolution] = await Promise.all([startSupabaseServer(), startEvolutionServer()]); });
afterAll(() => Promise.all([supabase.close(), evolution.close()]));

beforeEach(async () => {
  await seed(supabase.db);
  supabase.resetUsers();
  evolution.instances.clear();
  evolution.failures.clear();
  evolution.messages.length = 0;
  evolution.instances.set("appointly-1", { name: "appointly-1", state: "open" });
  await supabase.db.query("update businesses set plan = 'ai', whatsapp_enabled = true, whatsapp_instance = 'appointly-1' where id = $1", [BUSINESS.id]);
  // These people have written to the business before.
  await wrote("919975081343", "919876543210", "919975080000");
  cookieJar.clear();
  resetMemoryRateLimits();
  vi.mocked(Sentry.captureException).mockReset();
  sendEmail.mockReset().mockResolvedValue({ sent: true, skipped: false });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabase.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY);
  vi.stubEnv("CRON_SECRET", "cron-secret");
  vi.stubEnv("EVOLUTION_API_URL", evolution.url);
  vi.stubEnv("EVOLUTION_API_KEY", EVOLUTION_KEY);
  vi.stubEnv("WHATSAPP_WEBHOOK_URL", "https://n8n.example.com/webhook/x");
});

async function wrote(...phones: string[]) {
  for (const phone of phones) await supabase.db.query("insert into whatsapp_contacts (business_id, phone) values ($1, $2)", [BUSINESS.id, phone]);
}
const post = (body: object, headers = {}) => new Request("http://localhost/", { method: "POST", headers, body: JSON.stringify(body) });
const book = (changes: object = {}) =>
  createBooking(post({ slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Gajanan Shinde", customerPhone: "9975081343", startAt: indiaTime(day, "10:30"), endAt: indiaTime(day, "11:00"), ...changes }));
const texts = () => evolution.messages.map((message) => message.text);
async function signIn() {
  const { error } = await (await createClient()).auth.signInWithPassword({ email: OWNER.email, password: OWNER.password });
  if (error) throw error;
}

describe("WhatsApp messages to customers", () => {
  it("confirms a website booking from the business's number, naming the business", async () => {
    expect((await book()).status).toBe(201);
    expect(evolution.messages).toEqual([expect.objectContaining({ instance: "appointly-1", number: "919975081343" })]);
    expect(texts()[0]).toMatch(/^Hi Gajanan Shinde,\n\nYour appointment at \*Asha Dental\* is confirmed\.\n\nWhen: .+10:30 am\nWhat: Consultation\n\nTo change or cancel it, reply here\.\nReply STOP for no more updates\.$/);
  });

  it("tells customers when they or the business move or cancel", async () => {
    const { appointment } = await (await book()).json();
    const params = { params: Promise.resolve({ token: createManageToken(appointment.id) }) };
    expect((await changeBooking(post({ action: "reschedule", startAt: indiaTime(day, "12:00") }), params)).status).toBe(200);
    expect(texts()[1]).toMatch(/\*Asha Dental\* has been moved to a new time[^]+12:00 pm/);

    await signIn();
    const change = (body: object) => changeByOwner(post(body), { params: Promise.resolve({ id: BUSINESS.id, appointmentId: appointment.id }) });
    expect((await change({ start_at: indiaTime(day, "13:00"), end_at: indiaTime(day, "13:30") })).status).toBe(200);
    expect(texts()[2]).toContain("moved to a new time");
    expect((await change({ status: "cancelled" })).status).toBe(200);
    expect(texts()[3]).toMatch(/has been cancelled[^]+Reply here to book another time/);
    expect(evolution.messages).toHaveLength(4);
  });

  it("confirms a booking the owner adds", async () => {
    await signIn();
    const response = await addByOwner(post({ customerName: "Ravi", customerPhone: "+91 98765 43210", serviceId: SERVICE.id, startAt: indiaTime(day, "15:00") }), { params: Promise.resolve({ id: BUSINESS.id }) });
    expect(await response.json()).toMatchObject({ emailSent: false, whatsAppSent: true });
  });

  it("stays quiet when the assistant has already answered in the chat", async () => {
    const authorization = `Bearer ${await createBotKey(createAdminClient())}`;
    const ask = async (body: object) => (await askBot(post({ instance: "appointly-1", customerPhone: "919975081343", ...body }, { authorization }))).json();
    expect(await ask({ action: "business" })).toMatchObject({ businessType: "Clinic" });
    const { appointmentId } = await ask({ action: "book", date: day, time: "10:00", name: "Gr Shinde", reason: "toothache" });
    expect(await ask({ action: "cancel", appointmentId })).toMatchObject({ ok: true });
    expect(evolution.messages).toEqual([]);
  });

  it("sends nothing without WhatsApp, a usable number, or the business's consent", async () => {
    await book({ customerPhone: "12345" });
    await supabase.db.query("insert into business_notification_settings (business_id, email_booking_confirmation) values ($1, false)", [BUSINESS.id]);
    await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") });
    await supabase.db.exec("delete from business_notification_settings; update businesses set plan = 'basic', whatsapp_enabled = false");
    await book({ startAt: indiaTime(day, "13:00"), endAt: indiaTime(day, "13:30") });
    expect(evolution.messages).toEqual([]);
  });

  it("never lets a WhatsApp problem stop a booking", async () => {
    evolution.failures.add("sendText");
    expect((await book()).status).toBe(201);
    expect(String(vi.mocked(Sentry.captureException).mock.calls[0][0])).not.toContain("9198");
    // Not linked yet, or a person without WhatsApp: nothing to report.
    vi.mocked(Sentry.captureException).mockReset();
    evolution.failures.clear();
    expect((await book({ customerPhone: "9975080000", startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") })).status).toBe(201);
    evolution.instances.clear();
    expect((await book({ startAt: indiaTime(day, "13:00"), endAt: indiaTime(day, "13:30") })).status).toBe(201);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("cannot be used to send links or flood a phone", async () => {
    for (let hour = 9; hour < 17; hour += 1) {
      const time = String(hour).padStart(2, "0");
      expect((await book({ customerName: "Win now\nhttps://evil.example", startAt: indiaTime(day, `${time}:00`), endAt: indiaTime(day, `${time}:30`) })).status).toBe(201);
    }
    expect(evolution.messages).toHaveLength(6);
    expect(texts()[0]).toMatch(/^Hi,\n/);
    expect(texts().join()).not.toContain("evil");
  });
});

describe("WhatsApp consent", () => {
  let authorization: string;
  beforeEach(async () => {
    authorization = `Bearer ${await createBotKey(createAdminClient())}`;
    await supabase.db.exec("delete from whatsapp_contacts");
    Object.assign(evolution.instances.get("appointly-1")!, { ownerJid: "919812345678:7@s.whatsapp.net" });
  });
  const write = async (message?: string, customerPhone = "919975081343") => (await askBot(post({ action: "business", instance: "appointly-1", customerPhone, message }, { authorization }))).json();

  it("messages nobody who has not written first, and offers a button instead", async () => {
    const { updatesUrl, appointment } = await (await book()).json();
    expect(evolution.messages).toEqual([]);
    const link = new URL(updatesUrl);
    expect(link.origin + link.pathname).toBe("https://wa.me/919812345678");

    // Sending what the button typed confirms the booking, without the AI.
    expect(await write(link.searchParams.get("text")!)).toEqual({ ok: true, enabled: false });
    expect(texts()).toEqual([expect.stringMatching(/^Hi Gajanan Shinde,[^]+is confirmed[^]+What: Consultation/)]);

    // From now on they get messages, and no button.
    await signIn();
    await changeByOwner(post({ status: "cancelled" }), { params: Promise.resolve({ id: BUSINESS.id, appointmentId: appointment.id }) });
    expect(texts()[1]).toContain("cancelled");
    expect(await (await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") })).json()).toMatchObject({ updatesUrl: null });
    expect(evolution.messages).toHaveLength(3);
  });

  it("stops on STOP until they ask again, and still answers them", async () => {
    expect(await write("Hello")).toMatchObject({ enabled: true });
    expect(await write(" Stop. ")).toEqual({ ok: true, enabled: false });
    expect(texts()).toEqual([expect.stringContaining("no more updates from *Asha Dental*")]);
    expect((await (await book()).json()).updatesUrl).toContain("wa.me");
    // Writing again gets an answer, but does not undo STOP.
    expect(await write("please stop by at 5")).toMatchObject({ enabled: true });
    await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") });
    expect(evolution.messages).toHaveLength(1);
    await write("START");
    await book({ startAt: indiaTime(day, "13:00"), endAt: indiaTime(day, "13:30") });
    expect(evolution.messages).toHaveLength(3);
  });

  it("keeps consent per business and per number, and works with the older workflow", async () => {
    await write(undefined, "918888888888");
    await book();
    expect(evolution.messages).toEqual([]);
    await write();
    await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") });
    expect(evolution.messages).toHaveLength(1);
    await signIn();
    const { data } = await (await createClient()).from("whatsapp_contacts").select("phone");
    expect(data ?? []).toEqual([]);
  });

  it("offers no button when the number is not linked or Evolution is down", async () => {
    evolution.failures.add("connectionState");
    expect(await (await book()).json()).toMatchObject({ updatesUrl: null });
    evolution.failures.clear();
    evolution.instances.clear();
    expect(await (await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") })).json()).toMatchObject({ updatesUrl: null });
  });
});

describe("WhatsApp reminders with the earlier reminder", () => {
  beforeEach(() => supabase.db.query("insert into business_notification_settings (business_id, hour_reminder) values ($1, false)", [BUSINESS.id]));
  const run = async () => (await sendReminders(new Request("http://localhost/", { headers: { authorization: "Bearer cron-secret" } }))).json();
  async function insertDue(phone: string | null, email: string | null = null) {
    await supabase.db.exec("alter table appointments disable trigger validate_appointment_booking_trigger");
    await supabase.db.query(
      `insert into appointments (business_id, customer_name, customer_phone, customer_email, reason, start_at, end_at, created_at)
       values ($1, 'Asha', $2, $3, 'toothache', now() + interval '23.5 hours', now() + interval '24 hours', now() - interval '2 days')`, [BUSINESS.id, phone, email]);
    await supabase.db.exec("alter table appointments enable trigger validate_appointment_booking_trigger");
  }

  it("reminds WhatsApp customers once, with their reason", async () => {
    await insertDue("+919975081343");
    // The database starts the run on time for them too.
    await supabase.db.exec("delete from net.requests; select public.call_due_appointment_reminders()");
    expect((await supabase.db.query("select 1 from net.requests")).rows).toHaveLength(1);
    expect(await run()).toMatchObject({ sent: 1 });
    expect(await run()).toMatchObject({ sent: 0 });
    expect(texts()).toEqual([expect.stringMatching(/\*Asha Dental\* is coming up[^]+What: toothache/)]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("does not repeat an email because WhatsApp failed", async () => {
    evolution.failures.add("sendText");
    await insertDue("9975081343", "asha@example.com");
    expect(await run()).toMatchObject({ sent: 1 });
    await run();
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it("tries again after a fault, but not for someone without WhatsApp", async () => {
    evolution.failures.add("sendText");
    await insertDue("9975081343");
    expect(await run()).toMatchObject({ sent: 0 });
    evolution.failures.clear();
    expect(await run()).toMatchObject({ sent: 1 });

    await supabase.db.exec("delete from appointments");
    await insertDue("9975080000");
    await run();
    expect((await supabase.db.query("select 1 from notification_logs")).rows).toHaveLength(1);
  });
});

describe("the reminder one hour before", () => {
  const run = async () => (await sendReminders(new Request("http://localhost/", { headers: { authorization: "Bearer cron-secret" } }))).json();
  const databaseCalls = async () => {
    await supabase.db.exec("delete from net.requests; select public.call_due_appointment_reminders()");
    return (await supabase.db.query("select 1 from net.requests")).rows.length;
  };
  let texts: { textMessage: { text: string }; phoneNumbers: string[] }[];
  let smsStatus: number;
  async function insert({ minutes = 58, bookedHoursAgo = 48, phone = "9975081343" as string | null } = {}) {
    await supabase.db.exec("alter table appointments disable trigger validate_appointment_booking_trigger");
    const { rows } = await supabase.db.query<{ id: string }>(
      `insert into appointments (business_id, customer_name, customer_phone, reason, start_at, end_at, created_at)
       values ($1, 'Asha', $2, 'toothache', now() + $3 * interval '1 minute', now() + ($3 + 30) * interval '1 minute', now() - $4 * interval '1 hour') returning id`, [BUSINESS.id, phone, minutes, bookedHoursAgo]);
    await supabase.db.exec("alter table appointments enable trigger validate_appointment_booking_trigger");
    return rows[0].id;
  }

  beforeEach(() => {
    texts = [];
    smsStatus = 202;
    vi.stubEnv("SMS_GATE_USERNAME", "user");
    vi.stubEnv("SMS_GATE_PASSWORD", "sms-password");
    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (String(input) !== "https://api.sms-gate.app/3rdparty/v1/message") return realFetch(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${btoa("user:sms-password")}`);
      if (smsStatus < 300) texts.push(JSON.parse(String(init?.body)));
      return new Response("{}", { status: smsStatus });
    });
    return () => vi.mocked(globalThis.fetch).mockRestore();
  });
  const allowSms = () => supabase.db.query("insert into business_notification_settings (business_id, send_sms) values ($1, true) on conflict (business_id) do update set send_sms = true", [BUSINESS.id]);
  beforeEach(allowSms);
  /** Pretends the earlier, 24-hour reminder went out. */
  const dayReminderSent = (id: string) => supabase.db.query("insert into notification_logs (appointment_id, notification_type) values ($1, '24_hour_reminder')", [id]);

  it("goes out once, on WhatsApp and by SMS, after the earlier reminder", async () => {
    await dayReminderSent(await insert());
    expect(await databaseCalls()).toBe(1);
    expect(await run()).toMatchObject({ sent: 0, hourReminders: 1 });
    expect(evolution.messages).toEqual([expect.objectContaining({ number: "919975081343", text: expect.stringContaining("is in about 1 hour") })]);
    expect(texts).toEqual([{ phoneNumbers: ["+919975081343"], textMessage: { text: expect.stringMatching(/^Hi Asha, your appointment at Asha Dental is in about 1 hour\.\nWhen: [ -~]+\nWhat: [ -~]+$/) } }]);
    expect(await databaseCalls()).toBe(0);
    expect(await run()).toMatchObject({ hourReminders: 0 });
    expect(texts).toHaveLength(1);
  });

  it("is the only WhatsApp reminder when it is on", async () => {
    await insert({ minutes: 600 });
    expect(await databaseCalls()).toBe(0);
    expect(await run()).toMatchObject({ sent: 0 });
    expect(evolution.messages).toEqual([]);
  });

  it("waits until an hour before, and skips people who have only just booked", async () => {
    await dayReminderSent(await insert({ minutes: 70 }));
    await insert({ minutes: 20, bookedHoursAgo: 0 });
    expect(await databaseCalls()).toBe(0);
    expect(await run()).toMatchObject({ sent: 0, hourReminders: 0 });
  });

  it("can be turned off, and does not double up with a 1-hour main reminder", async () => {
    await supabase.db.query("update business_notification_settings set reminder_hours = 1");
    await insert();
    await run();
    await run();
    expect(evolution.messages).toHaveLength(1);
    await supabase.db.query("delete from notification_logs");
    await supabase.db.query("update business_notification_settings set hour_reminder = false, email_reminders = false");
    expect(await databaseCalls()).toBe(0);
    expect(await run()).toMatchObject({ hourReminders: 0 });
  });

  it("uses SMS alone when WhatsApp is off, never abroad, and tries again after a fault", async () => {
    await supabase.db.exec("update businesses set plan = 'basic', whatsapp_enabled = false");
    await insert();
    await insert({ minutes: 20, phone: "+447911123456" });
    smsStatus = 500;
    expect(await run()).toMatchObject({ hourReminders: 0 });
    smsStatus = 202;
    expect(await run()).toMatchObject({ hourReminders: 1 });
    expect(texts.map((item) => item.phoneNumbers[0])).toEqual(["+919975081343"]);
    expect(JSON.stringify(vi.mocked(Sentry.captureException).mock.calls)).not.toContain("99750");
  });

  it("stops texting at the daily limit but keeps using WhatsApp", async () => {
    await supabase.db.query("insert into sms_log (business_id) select $1 from generate_series(1, 90)", [BUSINESS.id]);
    await dayReminderSent(await insert());
    expect(await run()).toMatchObject({ hourReminders: 1 });
    expect(texts).toEqual([]);
    expect(evolution.messages).toHaveLength(1);
  });

  it("sends every channel the owner ticked, for bookings from the website and the calendar", async () => {
    await signIn();
    const add = async (hour: number) => (await addByOwner(post({ customerName: "Ravi", customerPhone: "9975081343", customerEmail: "ravi@example.com", serviceId: SERVICE.id, startAt: indiaTime(day, `${hour}:00`) }), { params: Promise.resolve({ id: BUSINESS.id }) })).json();
    expect(await add(10)).toMatchObject({ emailSent: true, smsSent: true, whatsAppSent: true });
    expect(texts[0].textMessage.text).toMatch(/^Hi Ravi, your appointment at Asha Dental is confirmed\.\nWhen: .+10:00 am\nWhat: Consultation$/);
    await supabase.db.query("update business_notification_settings set send_email = false, send_whatsapp = false");
    expect(await add(11)).toMatchObject({ emailSent: false, smsSent: true, whatsAppSent: false });
    const { appointment, updatesUrl } = await (await book({ startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "12:30") })).json();
    expect(updatesUrl).toBeNull();
    await changeByOwner(post({ status: "cancelled" }), { params: Promise.resolve({ id: BUSINESS.id, appointmentId: appointment.id }) });
    expect(texts.map((item) => item.textMessage.text).slice(2)).toEqual([expect.stringContaining("is confirmed."), expect.stringContaining("has been cancelled")]);
    await supabase.db.query("update business_notification_settings set send_sms = false");
    expect(await add(13)).toMatchObject({ emailSent: false, smsSent: false, whatsAppSent: false });
    expect((await supabase.db.query("select 1 from sms_log")).rows).toHaveLength(4);
  });

  it("does not remind on a channel that is off", async () => {
    await supabase.db.query("update business_notification_settings set send_sms = false, send_whatsapp = false");
    await insert();
    expect(await databaseCalls()).toBe(0);
    expect(await run()).toMatchObject({ hourReminders: 0 });
  });
});
