import { defineConfig, devices } from "@playwright/test";
import { ANON_KEY, EVOLUTION_KEY, SERVICE_ROLE_KEY } from "./tests/support/fixtures.mjs";
import { APP_URL, EVOLUTION_URL, SUPABASE_URL } from "./tests/e2e/urls";

export default defineConfig({
  testDir: "tests/e2e",
  // The tests share one database, so they run one at a time.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: APP_URL, trace: "retain-on-failure" },
  projects: [
    // PLAYWRIGHT_CHANNEL=chrome uses an installed Chrome instead of Playwright's own browser.
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL } },
  ],
  webServer: [
    {
      command: "node tests/support/evolution-server.mjs",
      url: `${EVOLUTION_URL}/health`,
      env: { PORT: new URL(EVOLUTION_URL).port },
    },
    {
      command: "node tests/support/supabase-server.mjs",
      url: `${SUPABASE_URL}/health`,
      env: { PORT: new URL(SUPABASE_URL).port },
    },
    {
      // NEXT_PUBLIC_ values are fixed at build time, so the tests need their own build.
      command: `npm run build && npm run start -- --port ${new URL(APP_URL).port}`,
      url: APP_URL,
      timeout: 300_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY,
        EVOLUTION_API_URL: EVOLUTION_URL,
        EVOLUTION_API_KEY: EVOLUTION_KEY,
        WHATSAPP_WEBHOOK_URL: "http://127.0.0.1:9/webhook",
        // Never send real email, reports or counters from a developer's own .env.local.
        RESEND_API_KEY: "",
        NEXT_PUBLIC_SENTRY_DSN: "",
        SENTRY_AUTH_TOKEN: "",
        UPSTASH_REDIS_REST_URL: "",
        KV_REST_API_URL: "",
      },
    },
  ],
});
