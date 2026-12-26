import { expect, it } from "vitest";
import { buildContentSecurityPolicy } from "@/lib/security/headers";

const options = {
  nonce: "abc123",
  supabaseUrl: "https://project.supabase.co",
  sentryDsn: "https://key@o1.ingest.sentry.io/2",
};

it("allows only nonced scripts and the services the app uses", () => {
  const csp = buildContentSecurityPolicy(options);
  expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic';");
  expect(csp).toContain("connect-src 'self' https://project.supabase.co wss://project.supabase.co https://o1.ingest.sentry.io;");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain("unsafe-eval");
});

it("ignores missing or malformed service URLs", () => {
  expect(buildContentSecurityPolicy({ nonce: "n", sentryDsn: "not a url" })).toContain("connect-src 'self';");
});

it("allows eval in development only", () => {
  expect(buildContentSecurityPolicy({ ...options, isDev: true })).toContain("'unsafe-eval'");
});
