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
  await supabase.db.query("update businesses set whatsapp_enabled = true, whatsapp_instance = 'appointly-1' where id = $1", [BUSINESS.id]);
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
    expect(texts()[0]).toMatch(/^Hi Gajanan Shinde,\n\nYour appointment at \*Asha Dental\* is confirmed\.\n\nWhen: .+10:30 am\nWhat: Consultation\n\nTo change or cancel it, reply here\.$/);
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
    await supabase.db.exec("delete from business_notification_settings; update businesses set whatsapp_enabled = false");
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

describe("WhatsApp reminders", () => {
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
