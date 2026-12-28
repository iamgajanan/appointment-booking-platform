import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/nextjs";
import { PATCH as updateBusiness } from "@/app/api/admin/businesses/[id]/route";
import { DELETE as disconnect, GET as getStatus, POST as connect } from "@/app/api/businesses/[id]/whatsapp/route";
import { resetMemoryRateLimits } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { startEvolutionServer } from "../support/evolution-server.mjs";
import { ADMIN, ANON_KEY, BUSINESS, EVOLUTION_KEY, OTHER_BUSINESS, OTHER_OWNER, OWNER, seed, SERVICE_ROLE_KEY } from "../support/fixtures.mjs";
import { startSupabaseServer } from "../support/supabase-server.mjs";

const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...cookieJar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => cookieJar.set(name, value),
  }),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), flush: vi.fn() }));

let supabase: Awaited<ReturnType<typeof startSupabaseServer>>;
let evolution: Awaited<ReturnType<typeof startEvolutionServer>>;
beforeAll(async () => { [supabase, evolution] = await Promise.all([startSupabaseServer(), startEvolutionServer()]); });
afterAll(() => Promise.all([supabase.close(), evolution.close()]));

beforeEach(async () => {
  await seed(supabase.db);
  supabase.resetUsers();
  supabase.failingTables.clear();
  evolution.instances.clear();
  evolution.failures.clear();
  cookieJar.clear();
  resetMemoryRateLimits();
  vi.mocked(Sentry.captureException).mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabase.url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", ANON_KEY);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY);
  vi.stubEnv("EVOLUTION_API_URL", `${evolution.url}/`);
  vi.stubEnv("EVOLUTION_API_KEY", EVOLUTION_KEY);
  vi.stubEnv("WHATSAPP_WEBHOOK_URL", "https://n8n.example.com/webhook/x");
  await signIn(ADMIN);
  expect((await setPlan("ai")).status).toBe(200);
  await signIn(OWNER);
});

async function signIn(user: typeof OWNER) {
  cookieJar.clear();
  const { error } = await (await createClient()).auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
}
const params = (id = BUSINESS.id) => ({ params: Promise.resolve({ id }) });
const request = (body: object = {}) => new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) });
const setPlan = (plan: string, instance = "") => updateBusiness(request({ plan, instance }), params());
const status = async () => (await getStatus(request(), params())).json();
const savedInstance = async () => (await supabase.db.query<{ whatsapp_instance: string | null }>("select whatsapp_instance from businesses where id = $1", [BUSINESS.id])).rows[0].whatsapp_instance;
const only = () => {
  expect(evolution.instances.size).toBe(1);
  return [...evolution.instances.values()][0];
};

describe("connecting a business's own WhatsApp number", () => {
  it("goes from a QR code to a connected number, with nothing to set up by hand", async () => {
    expect(await status()).toEqual({ state: "disconnected" });
    const response = await connect(request(), params());
    expect(response.status).toBe(201);
    const answer = await response.json();
    expect(answer).toEqual({ state: "connecting", qr: expect.stringMatching(/^data:image\/png/), pairingCode: null });
    expect(only()).toMatchObject({ name: await savedInstance(), groupsIgnore: true, webhook: { url: "https://n8n.example.com/webhook/x", events: ["MESSAGES_UPSERT"] } });
    expect(await status()).toMatchObject({ state: "connecting" });

    Object.assign(only(), { state: "open", ownerJid: "919812345678:7@s.whatsapp.net" });
    const connected = await status();
    expect(connected).toEqual({ state: "connected", number: "+919812345678" });
    expect(JSON.stringify([answer, connected])).not.toContain("secret");
    // Asking again must not replace a working number.
    expect(await (await connect(request(), params())).json()).toEqual(connected);
    expect(only().state).toBe("open");
  });

  it("gives a code to type for people using one phone", async () => {
    expect(await (await connect(request({ phone: "+91 98123-45678" }), params())).json()).toMatchObject({ pairingCode: "ABCD1234" });
    expect(only().number).toBe("919812345678");
    for (const phone of ["9812345678", "123", "hello"]) expect((await connect(request({ phone }), params())).status, phone).toBe(400);
  });

  it("starts each attempt afresh and leaves no old connection behind", async () => {
    await connect(request(), params());
    const first = await savedInstance();
    await connect(request({ phone: "+919812345678" }), params());
    expect(await savedInstance()).not.toBe(first);
    expect(only().name).toBe(await savedInstance());
  });

  it("disconnects, and an admin turning WhatsApp off disconnects too", async () => {
    await connect(request(), params());
    expect((await disconnect(request(), params())).status).toBe(200);
    expect(evolution.instances.size).toBe(0);
    expect((await disconnect(request(), params())).status).toBe(200);

    await connect(request(), params());
    await signIn(ADMIN);
    // Saving again without a change keeps the owner's number.
    const before = await savedInstance();
    await setPlan("ai");
    expect(await savedInstance()).toBe(before);
    expect(evolution.instances.size).toBe(1);
    // Dropping only the assistant keeps the number connected.
    await setPlan("messages");
    expect(await savedInstance()).toBe(before);
    await setPlan("basic");
    expect(evolution.instances.size).toBe(0);
    await signIn(OWNER);
    expect((await connect(request(), params())).status).toBe(403);
  });

  it("only signs out an instance that was set up by hand", async () => {
    evolution.instances.set("omnidecoder", { name: "omnidecoder", state: "open", ownerJid: "911111111111@s.whatsapp.net" });
    await signIn(ADMIN);
    await setPlan("ai", "omnidecoder");
    await signIn(OWNER);
    expect(await status()).toEqual({ state: "connected", number: "+911111111111" });
    await disconnect(request(), params());
    expect(only()).toMatchObject({ name: "omnidecoder", state: "close" });
    await connect(request(), params());
    expect(only()).toMatchObject({ name: "omnidecoder", state: "connecting" });
  });

  it("is only for the business's owner", async () => {
    await connect(request(), params());
    for (const user of [OTHER_OWNER, null]) {
      if (user) await signIn(user);
      else cookieJar.clear();
      const statuses = await Promise.all([getStatus, connect, disconnect].map(async (call) => (await call(request(), params())).status));
      expect(statuses).toEqual(Array(3).fill(user ? 404 : 401));
    }
    await signIn(OTHER_OWNER);
    expect((await connect(request(), params(OTHER_BUSINESS.id))).status).toBe(403);
    expect(evolution.instances.size).toBe(1);
  });

  it("fails politely, without passing on Evolution's messages", async () => {
    evolution.failures.add("create");
    const before = await savedInstance();
    const response = await connect(request(), params());
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("9198");
    expect(String(vi.mocked(Sentry.captureException).mock.calls[0][0])).not.toContain("9198");
    expect(await savedInstance()).toBe(before);
    vi.stubEnv("EVOLUTION_API_KEY", "");
    expect((await getStatus(request(), params())).status).toBe(503);
  });

  it("limits attempts", async () => {
    const statuses = [];
    for (let i = 0; i < 9; i += 1) statuses.push((await connect(request(), params())).status);
    expect(statuses.at(-1)).toBe(429);
    expect(evolution.instances.size).toBe(1);
  });
});
