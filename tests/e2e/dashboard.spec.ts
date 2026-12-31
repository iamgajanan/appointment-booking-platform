import { expect, test, type Page } from "@playwright/test";
import { ADMIN, BUSINESS, indiaDate, indiaTime, OTHER_BUSINESS, OWNER, SERVICE } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

const base = `/dashboard/business/${BUSINESS.id}`;
const SCREENS = ["", "/my-day", "/calendar", "/appointments", "/customers", "/services", "/team", "/hours", "/whatsapp", "/notifications", "/settings"];

test.beforeEach(async ({ request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
});

async function signIn(page: Page, user = OWNER) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/\/(dashboard\/business|admin)/);
}

async function book(page: Page, customerName: string, time: string, days = 3) {
  const start = indiaTime(indiaDate(days), time);
  const response = await page.request.post("/api/public/appointments", {
    data: { slug: BUSINESS.slug, serviceId: SERVICE.id, customerName, customerPhone: "9876543210", startAt: start, endAt: new Date(Date.parse(start) + 30 * 60_000).toISOString() },
  });
  expect(response.status()).toBe(201);
}

test("the sidebar reaches every screen", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("heading", { level: 1, name: BUSINESS.name })).toBeVisible();
  await expect(page.getByRole("link", { name: /Add a phone number/ })).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Business" });
  const screens: [string, string | RegExp][] = [
    ["Appointments", "Appointments"], ["Customers", "Customers"], ["Services", "Services"], ["Hours and holidays", "Hours and holidays"],
    ["Notifications", "Notifications"], ["Business profile", "Business profile"], ["Calendar", /\d+ \w+ – \d+ \w+ \d{4}/],
  ];
  for (const [link, heading] of screens) {
    await menu.getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(menu.getByRole("link", { name: link })).toHaveAttribute("aria-current", "page");
  }
  // Old bookmarks.
  await page.goto(`${base}/booking`);
  await expect(page).toHaveURL(new RegExp(`${base}/services$`));
});

test("an owner cannot open someone else's business", async ({ page }) => {
  await signIn(page);
  for (const screen of SCREENS) {
    await page.goto(`/dashboard/business/${OTHER_BUSINESS.id}${screen}`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByText(OTHER_BUSINESS.name)).toHaveCount(0);
  }
});

test("an owner with several businesses lands in one and switches between them", async ({ page, browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, ADMIN);
  const response = await admin.request.post("/api/admin/businesses", { data: { name: "Second Clinic", ownerName: "Owner", ownerEmail: OWNER.email } });
  expect(response.status()).toBe(201);

  // Straight to a dashboard, with no list to choose from.
  await signIn(page);
  await expect(page).toHaveURL(new RegExp(`${base}$`));
  await page.getByRole("navigation", { name: "Business" }).getByRole("link", { name: "Services" }).click();
  await expect(page.getByRole("heading", { name: SERVICE.name })).toBeVisible();
  await page.getByRole("combobox", { name: "Business" }).selectOption({ label: "Second Clinic" });
  // Same screen, other business.
  await expect(page).toHaveURL(/\/services$/);
  await expect(page.getByText("No services yet")).toBeVisible();
  // Next time, the one they used last opens.
  await page.goto("/dashboard");
  await expect(page.getByRole("combobox", { name: "Business" }).locator("option:checked")).toHaveText("Second Clinic");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
});

test("an owner adds, edits and hides a service that customers see", async ({ page }) => {
  await signIn(page);
  await page.goto(`${base}/services`);
  await page.getByRole("button", { name: "+ Add service" }).click();
  await page.getByLabel("Service name").fill("Cleaning");
  await page.getByLabel("Price (₹)").fill("800");
  await page.getByRole("button", { name: "Save service" }).click();
  const card = page.locator("article", { has: page.getByRole("heading", { name: "Cleaning" }) });
  await card.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Price (₹)").fill("950");
  await page.getByRole("button", { name: "Save service" }).click();
  await expect(card.getByText("₹950")).toBeVisible();

  const customer = await page.context().newPage();
  await customer.goto(`/book/${BUSINESS.slug}`);
  await expect(customer.getByLabel("Choose service")).toContainText("Cleaning · ₹950");
  await card.getByRole("button", { name: "Hide" }).click();
  await expect(card.getByText("Hidden")).toBeVisible();
  await customer.reload();
  await expect(customer.getByLabel("Choose service")).not.toContainText("Cleaning");
});

test.describe("an owner whose phone is in another timezone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("sees and moves appointments in the business's own time", async ({ page }) => {
    await book(page, "Asha Rao", "10:00");
    await signIn(page);
    await expect(page.getByText("Asha Rao")).toBeVisible();
    await page.goto(`${base}/appointments`);
    const card = page.locator("article", { has: page.getByRole("heading", { name: "Asha Rao" }) });
    await expect(card.getByText(/10:00\sam/i)).toBeVisible();
    await expect(card.getByRole("button", { name: "Mark completed" })).toHaveCount(0);

    await card.getByRole("button", { name: "Reschedule" }).click();
    await expect(page.getByLabel("New time")).toHaveValue("10:00");
    await page.getByLabel("New time").fill("15:00");
    await page.getByRole("button", { name: "Save time" }).click();
    await expect(page.getByRole("status")).toContainText(/moved to .*3:00\spm/i);
    await page.reload();
    await expect(card.getByText(/3:00\spm – 3:30\spm/i)).toBeVisible();

    page.on("dialog", (dialog) => dialog.accept());
    await card.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("No appointments here")).toBeVisible();
    await page.getByRole("button", { name: "Cancelled" }).click();
    await expect(card).toBeVisible();

    await page.goto(`${base}/customers`);
    await page.getByRole("link", { name: "View history" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Asha Rao" })).toBeVisible();
  });
});

test("every screen fits a phone, opens from the menu, and has no script errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => { if (/content security policy|hydrat/i.test(message.text())) problems.push(message.text()); });
  page.on("pageerror", (error) => problems.push(error.message));
  await page.setViewportSize({ width: 390, height: 844 });
  await book(page, "Asha Rao with a rather long customer name", "10:00");
  await signIn(page);
  await expect(page.getByRole("navigation", { name: "Business" })).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Business" }).getByRole("link", { name: "Services" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Services" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Business" })).toBeHidden();

  for (const screen of SCREENS) {
    await page.goto(`${base}${screen}`, { waitUntil: "networkidle" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), screen).toBeLessThanOrEqual(390);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone${screen.replace("/", "-")}.png`, fullPage: true });
  }
  if (process.env.SHOTS) {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.screenshot({ path: `${process.env.SHOTS}/phone-menu.png` });
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const screen of SCREENS) {
      await page.goto(`${base}${screen}`, { waitUntil: "networkidle" });
      await page.screenshot({ path: `${process.env.SHOTS}/desktop${screen.replace("/", "-")}.png` });
    }
  }
  expect(problems).toEqual([]);
});

test("login stays busy until the dashboard opens, and slow screens show a placeholder", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
  // Hold back the dashboard, as a slow connection would.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/dashboard/, async (route) => { await held; await route.continue(); });
  const signedIn = page.waitForResponse(/auth\/v1\/token/);
  await page.getByRole("button", { name: /log in/i }).click();
  await signedIn;
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Signing in…" })).toBeDisabled();
  release();
  await expect(page.getByRole("heading", { level: 1, name: BUSINESS.name })).toBeVisible();
  await page.unroute(/\/dashboard/);

  await page.waitForLoadState("networkidle");
  await page.route(/\/customers\?/, async (route) => {
    if (!route.request().headers()["next-router-prefetch"]) await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.getByRole("navigation", { name: "Business" }).getByRole("link", { name: "Customers" }).click();
  await expect(page.getByRole("status", { name: "Loading" })).toBeVisible({ timeout: 700 });
  await expect(page.getByRole("heading", { level: 1, name: "Customers" })).toBeVisible();
});

test("an owner changes the type of business", async ({ page, request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
  await page.goto("/login");
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill(OWNER.password);
  await page.getByRole("button", { name: /log in/i }).click();
  await page.waitForURL(/\/dashboard\/business/);
  await page.goto(`/dashboard/business/${BUSINESS.id}/settings`);
  await expect(page.getByLabel("Type of business")).toHaveValue("Clinic");
  await page.getByLabel("Type of business").selectOption("Salon");
  await page.getByLabel("Owner name").fill("Dr Meera");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText(/Now open Services/)).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/type.png` });
  await page.goto(`/dashboard/business/${BUSINESS.id}/team`);
  await expect(page.getByRole("article").filter({ hasText: "Dr Meera" }).getByText("Owner")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByText("Appointments are with Dr Meera.")).toBeVisible();
  await page.goto(`/dashboard/business/${BUSINESS.id}/services`);
  await page.getByRole("button", { name: "Use common services" }).click();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/common.png` });
  await page.getByRole("button", { name: "Add these and hide my others" }).click();
  await expect(page.getByText(/Services updated/)).toBeVisible();
  await expect(page.locator("article", { hasText: SERVICE.name }).getByText("Hidden")).toBeVisible();
  await page.goto(`/book/${BUSINESS.slug}`);
  await expect(page.getByText(/^Salon/)).toBeVisible();
  await expect(page.getByLabel("Choose service").locator("option")).toHaveText(["Haircut", "Hair spa", "Hair colour", "Facial"]);
});

test("an owner adds doctors, customers choose one, and both fit in the calendar", async ({ page }) => {
  await signIn(page);
  await page.goto(`${base}/team`);
  for (const name of ["Dr Asha Rao", "Dr Ravi"]) {
    await page.getByRole("button", { name: "+ Add doctor" }).click();
    const dialog = page.getByRole("dialog", { name: "Add doctor" });
    await dialog.getByLabel("Name").fill(name);
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(`${name} added.`)).toBeVisible();
  }
  await page.getByRole("article").filter({ hasText: "Dr Ravi" }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Own days and hours").check();
  await page.getByRole("button", { name: "Remove Sunday period 1" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Works Mon, Tue, Wed, Thu, Fri, Sat", { exact: true })).toBeVisible();
  await page.getByRole("article").filter({ hasText: "Dr Ravi" }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("All opening hours").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Works all opening hours")).toHaveCount(2);

  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/team.png` });

  const date = indiaDate(3);
  for (const [doctor, customer] of [["Dr Asha Rao", "First Patient"], ["Anyone available", "Second Patient"]]) {
    await page.goto(`/book/${BUSINESS.slug}`);
    await page.getByLabel("Choose doctor").selectOption({ label: doctor });
    await page.getByLabel("Choose date").fill(date);
    await page.getByRole("button", { name: /^10:00/ }).click();
    await page.getByPlaceholder("Full name").fill(customer);
    if (process.env.SHOTS) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${process.env.SHOTS}/book-phone.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    await page.getByPlaceholder("Phone number").fill("9876543210");
    await page.getByRole("button", { name: /Confirm appointment/ }).click();
    await expect(page.getByText(doctor === "Dr Asha Rao" ? "with Dr Asha Rao!" : "with Dr Ravi!")).toBeVisible();
  }

  await page.goto(`${base}/calendar?view=day&date=${date}`);
  const first = page.getByRole("button", { name: /First Patient/ });
  const second = page.getByRole("button", { name: /Second Patient/ });
  const [a, b] = [await first.boundingBox(), await second.boundingBox()];
  expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/team-calendar.png` });
  await page.getByRole("group", { name: "Show calendar of" }).getByRole("button", { name: "Dr Ravi" }).click();
  await expect(first).toHaveCount(0);

  await second.click();
  await expect(page.getByRole("dialog").getByText("with Dr Ravi")).toBeVisible();
  await page.getByRole("button", { name: "Move" }).click();
  await page.getByLabel("New time").fill("11:00");
  await page.getByRole("combobox", { name: /^With/ }).selectOption({ label: "Dr Asha Rao" });
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByText(/Second Patient is moved to .*11:00.* with Dr Asha Rao/)).toBeVisible();
});

test("a doctor signs in, works through their day and takes a break", async ({ page, browser, request }) => {
  await signIn(page);
  await page.goto(`${base}/team`);
  await page.getByRole("button", { name: "+ Add doctor" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill("Dr Ravi");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Give login" }).click();
  await page.getByLabel("Email address").fill("ravi@example.com");
  await page.getByRole("button", { name: "Send login link" }).click();
  await expect(page.getByText("Signs in as ravi@example.com")).toBeVisible();
  await page.goto(`${base}/my-day`);
  await expect(page.getByRole("heading", { name: "Dr Ravi's day" })).toBeVisible();

  const { rows } = { rows: await (await request.get(`${SUPABASE_URL}/test/links`)).json() };
  const doctor = await (await browser.newContext()).newPage();
  await doctor.goto(`/reset-password#token=${rows[0].token}&kind=${rows[0].kind}`);
  await doctor.getByLabel("New password").fill("ravi-password");
  await doctor.getByLabel("Confirm password").fill("ravi-password");
  await doctor.getByRole("button", { name: /save password/i }).click();
  await expect(doctor).toHaveURL(/\/my-day\//);
  await expect(doctor.getByText("Nobody booked today")).toBeVisible();
  const staffId = doctor.url().split("/").pop()!;

  for (const [customerName, minutes] of [["First Patient", 10], ["Second Patient", 45]] as const) {
    const startAt = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + minutes * 60_000).toISOString();
    const response = await page.request.post(`/api/businesses/${BUSINESS.id}/appointments`, { data: { customerName, customerPhone: "9876543210", serviceId: SERVICE.id, staffId, startAt, override: true } });
    expect(response.status()).toBe(201);
  }
  await doctor.reload();
  await doctor.getByRole("region", { name: "Next" }).getByRole("button", { name: "Start" }).click();
  await expect(doctor.getByRole("region", { name: "Now" })).toContainText("First Patient");
  if (process.env.SHOTS) await doctor.screenshot({ path: `${process.env.SHOTS}/my-day.png` });
  await doctor.getByRole("button", { name: "Done" }).click();
  await expect(doctor.getByRole("region", { name: "Next" })).toContainText("Second Patient");
  await expect(doctor.getByText("Finished (1)")).toBeVisible();

  await doctor.getByRole("button", { name: "Take a break" }).click();
  await doctor.getByRole("button", { name: "60 min" }).click();
  await doctor.getByRole("button", { name: "See who is affected" }).click();
  await expect(doctor.getByRole("listitem").filter({ hasText: "Second Patient" }).last()).toBeVisible();
  if (process.env.SHOTS) await doctor.screenshot({ path: `${process.env.SHOTS}/my-day-break.png` });
  await doctor.getByRole("button", { name: "Confirm break" }).click();
  await expect(doctor.getByText(/On a break until/)).toBeVisible();
  await doctor.getByRole("button", { name: "I'm back" }).click();
  await expect(doctor.getByRole("button", { name: "Take a break" })).toBeVisible();
  await doctor.setViewportSize({ width: 390, height: 844 });
  if (process.env.SHOTS) await doctor.screenshot({ path: `${process.env.SHOTS}/my-day-phone.png`, fullPage: true });
  expect(await doctor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Their login opens nothing else.
  await doctor.goto(`${base}/team`);
  await expect(doctor.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("the dashboard fits monitors, laptops and phones", async ({ page, request }) => {
  await signIn(page);
  for (const [width, height, sideways] of [[2560, 1300, 0.8], [1860, 900, 0.8], [1220, 560, 0.7], [390, 800, 0.85]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`${base}/calendar`);
    const calendar = page.getByRole("button", { name: /^Mon/ }).locator("xpath=ancestor::div[contains(@class, 'overflow-auto')]");
    const box = (await calendar.boundingBox())!;
    expect(box.width / width, `calendar at ${width}`).toBeGreaterThan(sideways);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `page at ${width}`).toBeLessThanOrEqual(width);
    // On a phone the arrows and the choice of view share one row.
    if (width === 390) {
      const [arrows, views] = [(await page.getByRole("button", { name: "Today" }).boundingBox())!, (await page.getByRole("group", { name: "View" }).boundingBox())!];
      expect(views.y).toBeLessThan(arrows.y + arrows.height);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fit-phone.png` });
    }
    // On a laptop the whole calendar and the whole menu are on the screen.
    if (width === 1220) {
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      await expect(page.getByRole("link", { name: "Notifications" })).toBeInViewport({ ratio: 1 });
    }
  }
  const icon = await page.locator('link[rel="icon"]').first().getAttribute("href");
  expect((await request.get(icon!)).status()).toBe(200);
});
