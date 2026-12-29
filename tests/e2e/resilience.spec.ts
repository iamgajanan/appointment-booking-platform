import { expect, test } from "@playwright/test";
import { BUSINESS, indiaDate } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

test.beforeEach(async ({ request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
});

test("unknown pages show the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to the homepage" }).click();
  await expect(page).toHaveURL("/");
});

test("the homepage leads to the legal pages and only sells what exists", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/coming soon|online payment/i)).toHaveCount(0);
  await expect(page.getByText(/webhook|calendar integration/i)).toHaveCount(0);
  await page.getByRole("link", { name: "Privacy", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
});

test("unknown booking links explain what to do", async ({ page }) => {
  const response = await page.goto("/book/no-such-business");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Booking page not found" })).toBeVisible();
});

test("the error page appears during an outage and recovers on retry", async ({ page, request }) => {
  await request.post(`${SUPABASE_URL}/test/fail`, { data: { tables: ["businesses"] } });
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();

  await request.post(`${SUPABASE_URL}/test/fail`, { data: { tables: [] } });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: BUSINESS.name })).toBeVisible();
});

test("pages send security headers and a fresh nonce", async ({ request }) => {
  const first = await request.get("/");
  const second = await request.get("/");
  const headers = first.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["x-powered-by"]).toBeUndefined();

  const nonce = /'nonce-([^']+)'/.exec(headers["content-security-policy"])?.[1];
  expect(nonce).toBeTruthy();
  expect(await first.text()).toContain(`nonce="${nonce}"`);
  expect(second.headers()["content-security-policy"]).not.toContain(nonce);
});

for (const path of ["/", "/login", "/signup", "/forgot-password", "/privacy", "/terms", `/book/${BUSINESS.slug}`, "/no-such-page"]) {
  test(`the content security policy does not break ${path}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (/content security policy|hydrat/i.test(message.text())) problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await page.goto(path, { waitUntil: "networkidle" });
    expect(problems).toEqual([]);
  });
}

test("public APIs answer repeated requests from one address with 429", async ({ request }) => {
  const url = `/api/public/availability?slug=${BUSINESS.slug}&date=${indiaDate(3)}`;
  const headers = { "x-forwarded-for": "203.0.113.7" };
  const statuses = [];
  for (let i = 0; i < 121; i += 1) statuses.push((await request.get(url, { headers })).status());
  expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
  expect(statuses[120]).toBe(429);
});
