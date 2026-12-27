import { expect, test, type Page } from "@playwright/test";
import { BUSINESS, indiaDate, indiaTime, OWNER, SERVICE } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

const calendar = `/dashboard/business/${BUSINESS.id}/calendar`;
const day = indiaDate(3);

test.beforeEach(async ({ page, request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
  await page.goto("/login");
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/\/dashboard\/business/);
});

const cell = (page: Page, time: string) => page.getByRole("button", { name: new RegExp(`^Add on .* at ${time}$`) });

test.describe("in another timezone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("an owner adds a walk-in, moves it and cancels it", async ({ page }) => {
    await page.goto(`${calendar}?view=day&date=${day}`);
    await cell(page, "10:00 am").click();
    const dialog = page.getByRole("dialog", { name: "Add booking" });
    await expect(dialog.getByLabel("Time")).toHaveValue("10:00");
    await dialog.getByLabel("Customer name").fill("Ravi Kumar");
    await dialog.getByRole("button", { name: "Save booking" }).click();
    await expect(page.getByRole("status")).toContainText(/Ravi Kumar is booked for .*10:00\sam/);
    const event = page.getByRole("button", { name: /Ravi Kumar/ });
    await expect(event).toContainText(`10:00 am · ${SERVICE.name}`);
    await expect(cell(page, "10:00 am")).toHaveCount(0);

    // After closing time: refused first, then allowed because the owner insists.
    await event.click();
    const details = page.getByRole("dialog", { name: "Ravi Kumar" });
    await details.getByRole("button", { name: "Move" }).click();
    await details.getByLabel("New time").fill("19:00");
    await details.getByRole("button", { name: "Save time" }).click();
    await expect(details.getByRole("alert")).toContainText("outside business hours");
    await details.getByRole("button", { name: "Do it anyway" }).click();
    await expect(page.getByRole("status")).toContainText(/moved to .*7:00\spm/);
    await expect(event).toContainText("7:00 pm");

    await event.click();
    await details.getByRole("button", { name: "Cancel appointment" }).click();
    await details.getByRole("button", { name: "Yes, cancel it" }).click();
    await expect(event).toHaveCount(0);
  });
});

test("blocked time disappears from the booking page until it is unblocked", async ({ page }) => {
  await page.goto(`${calendar}?view=day&date=${day}`);
  await cell(page, "11:00 am").click();
  await page.getByRole("button", { name: "Block time", exact: true }).click();
  await page.getByLabel("Reason").fill("Team meeting");
  await page.getByRole("button", { name: "Block this time" }).click();
  const block = page.getByRole("button", { name: /Team meeting/ });
  await expect(block).toBeVisible();

  const customer = await page.context().newPage();
  await customer.goto(`/book/${BUSINESS.slug}`);
  await customer.getByLabel("Choose date").fill(day);
  await expect(customer.getByRole("button", { name: "10:30 AM", exact: true })).toBeVisible();
  await expect(customer.getByRole("button", { name: "11:00 AM", exact: true })).toHaveCount(0);

  await block.click();
  await page.getByRole("button", { name: "Unblock this time" }).click();
  await expect(block).toHaveCount(0);
  await customer.reload();
  await customer.getByLabel("Choose date").fill(day);
  await expect(customer.getByRole("button", { name: "11:00 AM", exact: true })).toBeVisible();
});

test("the views agree, load other months, and survive a refresh", async ({ page }) => {
  const response = await page.request.post("/api/public/appointments", {
    data: { slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: "Asha Rao", startAt: indiaTime(day, "10:00"), endAt: indiaTime(day, "10:30") },
  });
  expect(response.status()).toBe(201);
  await page.goto(`${calendar}?view=week&date=${day}`);
  await expect(page.getByRole("button", { name: /Asha Rao/ })).toBeVisible();
  await page.getByRole("button", { name: "Month", exact: true }).click();
  const booked = page.getByRole("button", { name: /, 1 booked$/ });
  await expect(booked).toHaveCount(1);

  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(booked).toHaveCount(0);
  await expect(page.getByRole("button", { name: /, 0 booked$/ })).toHaveCount(42);
  await page.reload();
  await expect(page.getByRole("button", { name: "Month", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Previous month" }).click();
  await page.getByRole("button", { name: "Previous month" }).click();
  await booked.click();
  await expect(page.getByRole("button", { name: "Day", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /Asha Rao/ })).toBeVisible();
});

test("a phone opens on today and every view fits", async ({ browser, page }) => {
  const problems: string[] = [];
  const phone = await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Mobile/15E148", hasTouch: true, isMobile: true });
  const screen = await phone.newPage();
  screen.on("console", (message) => { if (/content security policy|hydrat/i.test(message.text())) problems.push(message.text()); });
  screen.on("pageerror", (error) => problems.push(error.message));
  for (const [name, time] of [["Asha Rao", "10:00"], ["Vikram Patil", "10:30"], ["Meera Joshi", "14:00"]]) {
    const start = indiaTime(day, time);
    await page.request.post("/api/public/appointments", { data: { slug: BUSINESS.slug, serviceId: SERVICE.id, customerName: name, customerPhone: "9876543210", startAt: start, endAt: new Date(Date.parse(start) + 30 * 60_000).toISOString() } });
  }
  await page.request.post(`/api/businesses/${BUSINESS.id}/blocks`, { data: { startAt: indiaTime(day, "12:00"), endAt: indiaTime(day, "13:00"), reason: "Lunch" } });

  await screen.goto(calendar, { waitUntil: "networkidle" });
  await expect(screen.getByRole("button", { name: "Day", exact: true })).toHaveAttribute("aria-pressed", "true");
  for (const view of ["day", "week", "month"]) {
    await screen.goto(`${calendar}?view=${view}&date=${day}`, { waitUntil: "networkidle" });
    expect(await screen.evaluate(() => document.documentElement.scrollWidth), view).toBeLessThanOrEqual(390);
    if (view !== "month") await expect(screen.getByRole("button", { name: /Vikram Patil/ })).toBeInViewport();
    if (process.env.SHOTS) await screen.screenshot({ path: `${process.env.SHOTS}/cal-phone-${view}.png` });
  }
  await screen.getByRole("button", { name: "Add", exact: true }).click();
  await expect(screen.getByRole("dialog", { name: "Add booking" })).toBeVisible();
  if (process.env.SHOTS) {
    await screen.screenshot({ path: `${process.env.SHOTS}/cal-phone-add.png` });
    await page.setViewportSize({ width: 1280, height: 850 });
    for (const view of ["week", "month"]) {
      await page.goto(`${calendar}?view=${view}&date=${day}`, { waitUntil: "networkidle" });
      await page.screenshot({ path: `${process.env.SHOTS}/cal-desktop-${view}.png` });
    }
  }
  expect(problems).toEqual([]);
});
