import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/public/enquiries/route";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn() }));
const details = { name: "Dr Meera <b>", phone: "98765 43210", city: "Pune", businessType: "Dental clinic", plan: "ai" };
const send = (body: unknown) => POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }));
let calls: { url: string; body: string }[];
let status: Record<string, number>;

beforeEach(() => {
  resetMemoryRateLimits();
  calls = [];
  status = { "api.resend.com": 200, "api.sms-gate.app": 202 };
  for (const [name, value] of Object.entries({ RESEND_API_KEY: "k", RESEND_FROM_EMAIL: "a@example.com", SMS_GATE_USERNAME: "u", SMS_GATE_PASSWORD: "p", ADMIN_ALERT_PHONE: "9975081343" })) vi.stubEnv(name, value);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    calls.push({ url: String(input), body: String(init?.body) });
    return new Response("{}", { status: status[new URL(String(input)).hostname] });
  });
});
afterEach(() => vi.restoreAllMocks());

it("emails and texts us each enquiry", async () => {
  expect((await send(details)).status).toBe(201);
  const email = JSON.parse(calls.find((call) => call.url.includes("resend"))!.body);
  expect(email).toMatchObject({ to: [CONTACT_EMAIL], subject: "New enquiry: Dr Meera <b>, Dental clinic in Pune" });
  expect(email.html).toContain("Dr Meera &lt;b&gt;");
  expect(email.html).not.toContain("Meera <b>");
  const sms = JSON.parse(calls.find((call) => call.url.includes("sms-gate"))!.body);
  expect(sms.phoneNumbers).toEqual(["+919975081343"]);
  expect(sms.textMessage.text).toContain("Call 98765 43210. Plan: AI Agent.");
});

it("works with one of the two, and says so when neither arrives", async () => {
  vi.stubEnv("ADMIN_ALERT_PHONE", "");
  expect((await send({ ...details, plan: "gold" })).status).toBe(201);
  expect(calls).toHaveLength(1);
  status["api.resend.com"] = 500;
  const response = await send(details);
  expect(response.status).toBe(502);
  expect((await response.json()).error).toContain(CONTACT_EMAIL);
});

it("refuses incomplete forms, bots and floods", async () => {
  for (const change of [{ name: " " }, { phone: "hello" }, { phone: "" }, { phone: "(...)" }, { city: "" }, { businessType: "Bank" }]) {
    resetMemoryRateLimits();
    expect((await send({ ...details, ...change })).status, JSON.stringify(change)).toBe(400);
  }
  resetMemoryRateLimits();
  expect((await send(null)).status).toBe(400);
  expect((await send({ ...details, website: "https://spam.example" })).status).toBe(201);
  expect(calls).toHaveLength(0);
  const statuses = [];
  for (let i = 0; i < 4; i += 1) statuses.push((await send(details)).status);
  expect(statuses).toEqual([201, 201, 201, 429]);
});
