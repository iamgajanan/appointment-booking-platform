import { expect, test, type Page } from "@playwright/test";
import { ADMIN, BUSINESS, indiaDate, OWNER } from "../support/fixtures.mjs";
import { EVOLUTION_URL, SUPABASE_URL } from "./urls";

test("an owner links their own number from their dashboard", async ({ page, browser, request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
  async function signIn(target: Page, user: typeof OWNER) {
    await target.goto("/login");
    await target.getByLabel("Email address").fill(user.email);
    await target.getByLabel("Password", { exact: true }).fill(user.password);
    await target.getByRole("button", { name: /log in/i }).click();
    await target.waitForURL(/\/(dashboard\/business|admin)/);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, OWNER);
  const screen = `/dashboard/business/${BUSINESS.id}/whatsapp`;
  await page.goto(screen);
  await expect(page.getByText("WhatsApp is not in your plan")).toBeVisible();

  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, ADMIN);
  await expect(admin).toHaveURL(/\/admin$/);
  await admin.goto(`/admin/clients/${BUSINESS.id}`);
  const card = admin.getByRole("region", { name: "Plan" });
  await card.getByRole("button", { name: "Change plan" }).click();
  await admin.getByRole("radio", { name: "Messages" }).check();
  await admin.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByText("Messages", { exact: true })).toBeVisible();

  // The owner's switches follow the plan.
  await page.goto(`/dashboard/business/${BUSINESS.id}/notifications`);
  await expect(page.getByRole("checkbox", { name: /^AI|book by WhatsApp chat/ })).toBeDisabled();
  await expect(page.getByRole("checkbox", { name: /^WhatsApp/ })).toBeEnabled();
  await page.getByRole("checkbox", { name: /^Earlier reminder/ }).uncheck();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: /^Earlier reminder/ })).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/notify.png`, fullPage: true });
  await page.goto(screen);
  if (process.env.SHOTS) { await page.getByRole("button", { name: "Connect WhatsApp" }).waitFor(); await page.screenshot({ path: `${process.env.SHOTS}/wa-start.png`, fullPage: true }); }
  await page.getByRole("button", { name: "Connect WhatsApp" }).click();
  const qr = page.getByRole("img", { name: "WhatsApp QR code" });
  await expect(qr).toBeVisible();
  // The security policy allows the picture, so it really shows.
  expect(await qr.evaluate((image: HTMLImageElement) => image.decode().then(() => image.naturalWidth))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.getByLabel("On this phone").check();
  await page.getByLabel("WhatsApp number with country code").fill("+91 98123 45678");
  await page.getByRole("button", { name: "Connect WhatsApp" }).click();
  await expect(page.getByText("ABCD-1234")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/wa-code.png`, fullPage: true });

  // The page notices by itself when the phone finishes.
  await request.post(`${EVOLUTION_URL}/test/scan`);
  await expect(page.getByRole("heading", { name: "+919812345678" })).toBeVisible({ timeout: 15_000 });
  // Customers who book on the website are invited to start the chat themselves.
  const customer = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await customer.goto(`/book/${BUSINESS.slug}`);
  await customer.getByLabel("Choose date").fill(indiaDate(5));
  await customer.getByRole("button", { name: /^\d+:\d+/ }).first().click();
  await customer.getByPlaceholder("Full name").fill("Asha Rao");
  await customer.getByPlaceholder("Phone number").fill("9876543210");
  await customer.getByRole("button", { name: /Confirm appointment/ }).click();
  await expect(customer.getByRole("link", { name: "Get updates on WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/919812345678\?text=/);
  if (process.env.SHOTS) await customer.screenshot({ path: `${process.env.SHOTS}/updates.png` });

  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("button", { name: "Connect WhatsApp" })).toBeVisible();
  expect(await (await request.get(`${EVOLUTION_URL}/test/instances`)).json()).toEqual([]);
});
