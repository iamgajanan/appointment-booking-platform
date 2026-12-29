import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/public/enquiries/route";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";
import { ANON_KEY, seed, SERVICE_ROLE_KEY } from "../support/fixtures.mjs";
import { startSupabaseServer } from "../support/supabase-server.mjs";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn() }));
const details = { name: "Dr Meera <b>", businessName: "Meera Dental", email: " Meera@Example.com ", phone: "98765 43210", city: "Pune", businessType: "Dental clinic", plan: "ai" };
const send = (body: unknown) => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }));
let calls: { url: string; body: string }[];
let status: Record<string, number>;

let supabase: Awaited<ReturnType<typeof startSupabaseServer>>;
beforeAll(async () => { supabase = await startSupabaseServer(); });
afterAll(() => supabase.close());
const saved = async () => (await supabase.db.query("select * from enquiries")).rows;

beforeEach(async () => {
  await seed(supabase.db);
  await supabase.db.exec("delete from enquiries");
  supabase.failingTables.clear();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabase.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY);
  resetMemoryRateLimits();
  calls = [];
  status = { "api.resend.com": 200, "api.sms-gate.app": 202 };
  for (const [name, value] of Object.entries({ RESEND_API_KEY: "k", RESEND_FROM_EMAIL: "a@example.com", SMS_GATE_USERNAME: "u", SMS_GATE_PASSWORD: "p", ADMIN_ALERT_PHONE: "9975081343" })) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (String(input instanceof Request ? input.url : input).startsWith(supabase.url)) return realFetch(input, init);
    calls.push({ url: String(input), body: String(init?.body) });
    return new Response("{}", { status: status[new URL(String(input)).hostname] });
  });
});
afterEach(() => vi.restoreAllMocks());

it("saves each new client, inactive, and emails and texts us", async () => {
  expect((await send(details)).status).toBe(201);
  expect(await saved()).toEqual([expect.objectContaining({ business_name: "Meera Dental", email: "meera@example.com", business_type: "Dental clinic", plan: "ai", status: "waiting", business_id: null })]);
  // Nobody gets a login or a booking page by filling in the form.
  expect((await supabase.db.query("select 1 from businesses where name = 'Meera Dental'")).rows).toHaveLength(0);
  const email = JSON.parse(calls.find((call) => call.url.includes("resend"))!.body);
  expect(email).toMatchObject({ to: [CONTACT_EMAIL], subject: "New client: Meera Dental, Dental clinic in Pune" });
  expect(email.html).toContain("Dr Meera &lt;b&gt;");
  expect(email.html).not.toContain("Meera <b>");
  const sms = JSON.parse(calls.find((call) => call.url.includes("sms-gate"))!.body);
  expect(sms.phoneNumbers).toEqual(["+919975081343"]);
  expect(sms.textMessage.text).toContain("Call 98765 43210. Plan: AI Agent.");
});

it("counts as received when saved or announced, and says so when neither works", async () => {
  vi.stubEnv("ADMIN_ALERT_PHONE", "");
  expect((await send({ ...details, plan: "gold" })).status).toBe(201);
  expect(calls).toHaveLength(1);
  status["api.resend.com"] = 500;
  expect((await send(details)).status).toBe(201);
  supabase.failingTables.add("enquiries");
  const response = await send(details);
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain(CONTACT_EMAIL);
});

it("refuses incomplete forms, bots and floods", async () => {
  for (const change of [{ name: " " }, { businessName: "" }, { email: "" }, { email: "meera" }, { phone: "hello" }, { phone: "" }, { phone: "(...)" }, { city: "" }, { businessType: "Bank" }]) {
    resetMemoryRateLimits();
    expect((await send({ ...details, ...change })).status, JSON.stringify(change)).toBe(400);
  }
  resetMemoryRateLimits();
  expect((await send(null)).status).toBe(400);
  expect((await send({ ...details, website: "https://spam.example" })).status).toBe(201);
  expect(calls).toHaveLength(0);
  expect(await saved()).toHaveLength(0);
  const statuses = [];
  for (let i = 0; i < 4; i += 1) statuses.push((await send(details)).status);
  expect(statuses).toEqual([201, 201, 201, 429]);
});
