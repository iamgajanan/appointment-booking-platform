import { expect, test, type Page } from "@playwright/test";
import { ADMIN, BUSINESS, OWNER } from "../support/fixtures.mjs";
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
  await page.getByRole("button", { name: "+ Add business" }).click();
  await page.getByLabel("Business name").fill("Meera Dental");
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
  const card = page.locator("article", { has: page.getByRole("heading", { name: BUSINESS.name }) });
  page.on("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: "Pause bookings" }).click();
  await expect(card.getByText("Paused")).toBeVisible();
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByText(/not taking online bookings/)).toBeVisible();

  await page.goto("/admin");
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
  await page.getByRole("button", { name: "+ Add business" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
