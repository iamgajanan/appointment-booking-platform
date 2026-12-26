import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, enforceRateLimit, getClientIp, resetMemoryRateLimits } from "@/lib/security/rate-limit";

const policy = { name: "test", limit: 2, windowSeconds: 60 };
const from = (ip: string) => new Request("http://localhost/", { headers: { "x-forwarded-for": ip } });

beforeEach(() => {
  resetMemoryRateLimits();
  for (const name of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
    vi.stubEnv(name, undefined);
  }
});
afterEach(() => vi.useRealTimers());

describe("in-memory limits", () => {
  it("blocks requests over the limit with a 429 and Retry-After", async () => {
    expect(await enforceRateLimit(from("1.1.1.1"), policy)).toBeNull();
    expect(await enforceRateLimit(from("1.1.1.1"), policy)).toBeNull();
    const blocked = await enforceRateLimit(from("1.1.1.1"), policy);
    expect(blocked?.status).toBe(429);
    expect(Number(blocked?.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await blocked?.json()).toEqual({ error: expect.stringContaining("Too many requests") });
  });

  it("counts each address and each policy separately", async () => {
    await checkRateLimit(from("1.1.1.1"), policy);
    await checkRateLimit(from("1.1.1.1"), policy);
    expect((await checkRateLimit(from("2.2.2.2"), policy)).allowed).toBe(true);
    expect((await checkRateLimit(from("1.1.1.1"), { ...policy, name: "other" })).allowed).toBe(true);
    expect((await checkRateLimit(from("1.1.1.1"), policy)).allowed).toBe(false);
  });

  it("allows requests again when the window ends", async () => {
    vi.useFakeTimers();
    for (let i = 0; i < 3; i += 1) await checkRateLimit(from("1.1.1.1"), policy);
    vi.advanceTimersByTime(60_001);
    expect((await checkRateLimit(from("1.1.1.1"), policy)).allowed).toBe(true);
  });
});

describe("Redis limits", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.com");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  });

  it("uses the shared count and never sends the raw IP", async () => {
    const fetchMock = vi.fn(async () => Response.json([{ result: null }, { result: 3 }, { result: 42_000 }]));
    vi.stubGlobal("fetch", fetchMock);
    const result = await checkRateLimit(from("1.1.1.1"), policy);
    expect(result).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 42 });
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain("1.1.1.1");
  });

  it("falls back to memory, still limited, when Redis is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect((await checkRateLimit(from("1.1.1.1"), policy)).allowed).toBe(true);
    await checkRateLimit(from("1.1.1.1"), policy);
    expect((await checkRateLimit(from("1.1.1.1"), policy)).allowed).toBe(false);
  });
});

it("prefers x-real-ip, then the first forwarded address", () => {
  expect(getClientIp(new Request("http://x/", { headers: { "x-real-ip": "9.9.9.9", "x-forwarded-for": "1.1.1.1" } }))).toBe("9.9.9.9");
  expect(getClientIp(from("1.1.1.1, 2.2.2.2"))).toBe("1.1.1.1");
  expect(getClientIp(new Request("http://x/"))).toBe("unknown");
});
