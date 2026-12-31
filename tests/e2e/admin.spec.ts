import { expect, test, type Page } from "@playwright/test";
import { ADMIN, BUSINESS, indiaDate, OWNER } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

test.beforeEach(async ({ request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
});

async function signIn(page: Page, user: { email: string; password: string }) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: /log in/i }).click();
}

async function choosePassword(page: Page, password: string) {
  await page.getByLabel("New password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /save password/i }).click();
}

test("an admin adds a business and its owner sets a password and signs in", async ({ page, browser, request }) => {
  await signIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("link", { name: "+ Add client" }).click();
  await page.getByLabel("Business name").fill("Meera Dental");
  await page.getByRole("combobox", { name: /^Plan/ }).selectOption("Messages");
  await page.getByLabel("Type of business").selectOption("Other");
  await page.getByLabel("What kind of business?").fill("Yoga studio");
  await page.getByLabel("Owner's name").fill("Meera");
  await page.getByLabel("Owner's email").fill("meera@example.com");
  await page.getByRole("button", { name: "Add and send invitation" }).click();
  await expect(page.getByText(/Meera Dental added/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meera Dental" })).toBeVisible();

  const [{ token, kind }] = await (await request.get(`${SUPABASE_URL}/test/links`)).json();
  const link = `/reset-password#token=${token}&kind=${kind}`;
  const owner = await (await browser.newContext()).newPage();
  // Only opening the link, as an email scanner would, must not use it up.
  await owner.goto(link);
  await owner.goto("/login");
  await owner.goto(link);
  await choosePassword(owner, "meera-password");
  await expect(owner).toHaveURL(/\/dashboard\/business\/[^/]+$/);
  await expect(owner.getByRole("heading", { name: "Meera Dental" })).toBeVisible();
  await expect(owner.getByRole("heading", { name: BUSINESS.name })).toHaveCount(0);
  await owner.goto("/admin");
  await expect(owner.getByRole("heading", { name: "Page not found" })).toBeVisible();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(link);
  await choosePassword(stranger, "another-password");
  await expect(stranger.getByText(/expired or was already used/)).toBeVisible();
  await signIn(stranger, { email: "meera@example.com", password: "meera-password" });
  await expect(stranger).toHaveURL(/\/dashboard\/business\/[^/]+$/);
});

test("pausing a business closes its booking page until it is resumed", async ({ page }) => {
  await signIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto(`/admin/clients/${BUSINESS.id}`);
  const card = page.getByRole("region", { name: "Online bookings" });
  page.on("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Pause bookings" }).click();
  await expect(card.getByText("Paused")).toBeVisible();
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByText(/not taking online bookings/)).toBeVisible();

  await page.goto(`/admin/clients/${BUSINESS.id}`);
  await card.getByRole("button", { name: "Resume bookings" }).click();
  await expect(card.getByText("Active")).toBeVisible();
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByLabel("Choose date")).toBeVisible();
});

test("an owner who forgot their password gets back in", async ({ page, request }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.getByRole("button", { name: /send reset link/i }).click();
  await expect(page.getByRole("status")).toContainText("on its way");
  await expect.poll(async () => (await (await request.get(`${SUPABASE_URL}/test/links`)).json()).length).toBe(1);
  const [{ token, kind }] = await (await request.get(`${SUPABASE_URL}/test/links`)).json();
  await page.goto(`/reset-password#token=${token}&kind=${kind}`);
  await choosePassword(page, "a-new-password");
  await expect(page).toHaveURL(/\/dashboard\/business\/[^/]+$/);
  await expect(page.getByRole("heading", { name: BUSINESS.name })).toBeVisible();
});

test("the admin page works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, ADMIN);
  for (const screen of ["", "/new-clients", "/clients", "/clients/new", `/clients/${BUSINESS.id}`, "/settings"]) {
    await page.goto(`/admin${screen}`, { waitUntil: "networkidle" });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/admin-phone${screen.replaceAll("/", "-").slice(0, 14)}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), screen).toBeLessThanOrEqual(390);
  }
  await page.goto("/admin");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("an admin sets the plan, and a WhatsApp booking shows its reason in the calendar", async ({ page, browser }) => {
  await signIn(page, ADMIN);
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Create key" }).click();
  const key = await page.getByText(/^Bearer apw_/).textContent();
  await page.reload();
  await expect(page.getByText(/^Bearer apw_/)).toHaveCount(0);
  await expect(page.getByText("It has not been used yet.")).toBeVisible();

  await page.goto(`/admin/clients/${BUSINESS.id}`);
  const card = page.getByRole("region", { name: "Plan" });
  await card.getByRole("button", { name: "Change plan" }).click();
  await page.getByRole("radio", { name: "AI Agent" }).check();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/plan.png` });
  await page.getByText("Use a number I set up in Evolution").click();
  await page.getByLabel(/Existing Evolution instance/).fill("asha-clinic");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByText("AI Agent", { exact: true })).toBeVisible();

  const day = indiaDate(3);
  const response = await page.request.post("/api/bot/whatsapp", {
    headers: { Authorization: key! },
    data: { action: "book", instance: "asha-clinic", customerPhone: "919876543210", date: day, time: "10:00", name: "Asha Rao", reason: "Headache since Monday" },
  });
  expect(await response.json()).toMatchObject({ ok: true });

  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, OWNER);
  await owner.waitForURL(/\/dashboard\/business/);
  await owner.goto(`/dashboard/business/${BUSINESS.id}/calendar?view=day&date=${day}`);
  const event = owner.getByRole("button", { name: /Asha Rao/ });
  await expect(event).toContainText("10:00 am · Headache since Monday");
  await event.click();
  await expect(owner.getByRole("link", { name: "message them on WhatsApp" })).toHaveAttribute("href", "https://wa.me/919876543210");
});

test("an admin sees growth, finds a client and keeps their payment date", async ({ page }) => {
  await signIn(page, ADMIN);
  await expect(page.getByRole("link", { name: /^Active clients/ })).toContainText("2");
  await expect(page.getByRole("figure").first()).toContainText("New clients by month");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/admin.png`, fullPage: true });
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Clients", exact: true }).click();
  await page.getByLabel("Search clients").fill("asha");
  await expect(page.getByRole("row")).toHaveCount(2);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/admin-clients.png` });
  await page.getByRole("link", { name: BUSINESS.name }).click();
  await page.getByLabel("Paid until").fill(indiaDate(-2));
  await page.getByRole("button", { name: "Save payment details" }).click();
  await expect(page.getByText("Payment details saved.")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/admin-client.png`, fullPage: true });
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: /Payment ended 2 days ago/ })).toBeVisible();
});
