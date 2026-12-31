import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

type Policy = { name: string; limit: number; windowSeconds: number };
type Result = { allowed: boolean; limit: number; remaining: number; retryAfterSeconds: number };

/**
 * Limits are per IP address unless noted. Mobile carriers put many customers behind one
 * address, so these stop scripted abuse without blocking a busy network.
 */
export const RATE_LIMITS = {
  publicBooking: { name: "public-booking", limit: 20, windowSeconds: 600 },
  manageBooking: { name: "manage-booking", limit: 30, windowSeconds: 600 },
  passwordReset: { name: "password-reset", limit: 10, windowSeconds: 600 },
  /** Counted per email address, so nobody's inbox can be flooded. */
  passwordResetPerEmail: { name: "password-reset-email", limit: 3, windowSeconds: 3600 },
  /** Counted per WhatsApp customer: every request comes from the same assistant. */
  whatsAppCustomer: { name: "whatsapp-customer", limit: 60, windowSeconds: 600 },
  /** Counted per business. Each attempt opens a new WhatsApp connection. */
  whatsAppConnect: { name: "whatsapp-connect", limit: 8, windowSeconds: 600 },
  /** Counted per business and customer number, so nobody's phone can be flooded from a booking page. */
  whatsAppNotice: { name: "whatsapp-notice", limit: 6, windowSeconds: 3600 },
  /** Counted per customer number. */
  smsNotice: { name: "sms-notice", limit: 4, windowSeconds: 3600 },
  /** Counted per staff member, so customers are not messaged again and again. */
  runningLate: { name: "running-late", limit: 4, windowSeconds: 3600 },
  /** Counted per owner. Each one sends an email. */
  staffInvite: { name: "staff-invite", limit: 20, windowSeconds: 3600 },
  enquiry: { name: "enquiry", limit: 5, windowSeconds: 3600 },
  publicAvailability: { name: "public-availability", limit: 120, windowSeconds: 60 },
} satisfies Record<string, Policy>;

const MAX_MEMORY_KEYS = 10_000;
const memory = new Map<string, { count: number; resetAt: number }>();

export function resetMemoryRateLimits() {
  memory.clear();
}

export function getClientIp(request: Request): string {
  // Vercel overwrites both headers, so clients cannot spoof them there.
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function hitMemory(key: string, windowMs: number, now: number) {
  const current = memory.get(key);
  if (current && current.resetAt > now) {
    current.count += 1;
    return { count: current.count, ttlMs: current.resetAt - now };
  }

  if (memory.size >= MAX_MEMORY_KEYS) {
    for (const [storedKey, entry] of memory) if (entry.resetAt <= now) memory.delete(storedKey);
    // Still full of live windows: drop the oldest rather than grow without bound.
    if (memory.size >= MAX_MEMORY_KEYS) memory.delete(memory.keys().next().value!);
  }

  memory.set(key, { count: 1, resetAt: now + windowMs });
  return { count: 1, ttlMs: windowMs };
}

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function hitRedis(config: { url: string; token: string }, key: string, windowMs: number) {
  const response = await fetch(`${config.url}/multi-exec`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
    // SET NX starts the window and its expiry together, so a key can never be left without a TTL.
    body: JSON.stringify([
      ["SET", key, "0", "PX", String(windowMs), "NX"],
      ["INCR", key],
      ["PTTL", key],
    ]),
    cache: "no-store",
    signal: AbortSignal.timeout(1_000),
  });
  if (!response.ok) throw new Error(`Rate limit store returned HTTP ${response.status}`);

  const results = (await response.json()) as { result?: unknown }[];
  const count = Number(results[1]?.result);
  const ttlMs = Number(results[2]?.result);
  if (!Number.isFinite(count) || !Number.isFinite(ttlMs)) throw new Error("Unexpected rate limit store response");
  return { count, ttlMs };
}

/** Counts by IP address unless given something else to count by. */
export async function checkRateLimit(request: Request, policy: Policy, subject = getClientIp(request)): Promise<Result> {
  const windowMs = policy.windowSeconds * 1000;
  // Hashed so raw IPs and email addresses are never stored.
  const client = createHash("sha256").update(subject).digest("hex").slice(0, 32);
  const key = `rate-limit:${policy.name}:${client}`;
  const redis = getRedisConfig();

  let hit: { count: number; ttlMs: number };
  if (redis) {
    try {
      hit = await hitRedis(redis, key, windowMs);
    } catch (error) {
      // A store outage must not stop customers booking. Fall back to this instance's counter.
      console.error("Rate limit store unavailable", error instanceof Error ? error.message : "Unknown error");
      hit = hitMemory(key, windowMs, Date.now());
    }
  } else {
    hit = hitMemory(key, windowMs, Date.now());
  }

  return {
    allowed: hit.count <= policy.limit,
    limit: policy.limit,
    remaining: Math.max(0, policy.limit - hit.count),
    retryAfterSeconds: Math.max(1, Math.ceil(hit.ttlMs / 1000)),
  };
}

/** Returns a 429 response when the caller is over the limit, otherwise null. */
export async function enforceRateLimit(request: Request, policy: Policy) {
  const result = await checkRateLimit(request, policy);
  if (result.allowed) return null;

  return NextResponse.json(
    { error: "Too many requests. Please wait a moment and try again." },
    {
      status: 429,
      headers: {
        "Retry-After": String(result.retryAfterSeconds),
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
      },
    },
  );
}
