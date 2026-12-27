import { expect, test, type Page } from "@playwright/test";
import { BUSINESS, indiaDate, OWNER } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

test.beforeEach(async ({ request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
});

async function signIn(page: Page, password = OWNER.password) {
  await page.getByLabel("Email address").fill(OWNER.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
}

test.describe("a customer in another timezone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("books without signing in, and the owner sees the booking", async ({ page }) => {
    await page.goto(`/book/${BUSINESS.slug}`);
    await expect(page.getByRole("heading", { name: BUSINESS.name })).toBeVisible();
    await page.getByLabel("Choose date").fill(indiaDate(3));

    await page.getByRole("button", { name: "10:00 AM", exact: true }).click();
    await page.getByPlaceholder("Full name").fill("Asha Rao");
    await page.getByPlaceholder("Phone number").fill("+91 98765 43210");
    await page.getByRole("button", { name: /confirm appointment/i }).click();
    await expect(page.getByText("Appointment booked successfully!")).toBeVisible();

    // The time is gone for the next customer too, and its neighbours are not.
    await page.reload();
    await page.getByLabel("Choose date").fill(indiaDate(3));
    await expect(page.getByRole("button", { name: "10:30 AM", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "9:30 AM", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "10:00 AM", exact: true })).toHaveCount(0);

    await page.goto("/login");
    await signIn(page);
    await expect(page).toHaveURL(/\/dashboard\/business\/[^/]+$/);
    await page.goto(`/dashboard/business/${BUSINESS.id}/appointments`);
    await expect(page.getByText("Asha Rao").first()).toBeVisible();
  });
});

test("an owner adds a lunch break and a holiday that customers see", async ({ page }) => {
  const day = indiaDate(3);
  const weekday = new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { weekday: "long", timeZone: "UTC" });
  await page.goto("/login");
  await signIn(page);
  await expect(page).toHaveURL(/\/dashboard\/business\/[^/]+$/);
  await page.goto(`/dashboard/business/${BUSINESS.id}/hours`);

  const dayCard = page.locator("div.rounded-2xl", { has: page.getByRole("heading", { name: weekday, exact: true }) });
  await dayCard.getByRole("button", { name: "+ Add break" }).click();
  await expect(page.getByLabel(`${weekday} period 2 opens`)).toHaveValue("14:00");
  await page.getByRole("button", { name: /save working hours/i }).click();
  await expect(page.getByText("Working hours saved successfully.")).toBeVisible();

  await page.getByLabel("First day").fill(indiaDate(4));
  await page.getByLabel("Reason (optional)").fill("Diwali");
  await page.getByRole("button", { name: "Add day off" }).click();
  await expect(page.getByText("Day off saved. Customers can no longer book these dates.")).toBeVisible();

  await page.goto(`/book/${BUSINESS.slug}`);
  await page.getByLabel("Choose date").fill(day);
  await expect(page.getByRole("button", { name: "2:00 PM", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "1:00 PM", exact: true })).toHaveCount(0);
  await page.getByLabel("Choose date").fill(indiaDate(4));
  await expect(page.getByText("Closed on this date: Diwali. Try another day.")).toBeVisible();
});

test("a customer reschedules and then cancels from the booking link", async ({ page }) => {
  await page.goto(`/book/${BUSINESS.slug}`);
  await page.getByLabel("Choose date").fill(indiaDate(3));
  await page.getByRole("button", { name: "10:00 AM", exact: true }).click();
  await page.getByPlaceholder("Full name").fill("Asha Rao");
  await page.getByPlaceholder("Phone number").fill("+91 98765 43210");
  await page.getByRole("button", { name: /confirm appointment/i }).click();
  await page.getByRole("link", { name: "Cancel or reschedule it" }).click();
  await expect(page).toHaveURL(/\/manage\//);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await page.getByRole("button", { name: "Reschedule" }).click();
  await page.getByLabel("New date").fill(indiaDate(4));
  await page.getByRole("button", { name: "3:00 PM", exact: true }).click();
  await page.getByRole("button", { name: "Move to 3:00 PM" }).click();
  await expect(page.getByText("Your appointment is moved to the new time.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/3:00 pm/i)).toBeVisible();

  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await page.getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByText("Your appointment is cancelled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reschedule" })).toHaveCount(0);
});

test("a wrong manage link shows a helpful page", async ({ page }) => {
  const response = await page.goto(`/manage/${crypto.randomUUID()}.forged`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Appointment not found" })).toBeVisible();
});

test("visitors are sent from the dashboard to login", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
});

test("a wrong password shows an error", async ({ page }) => {
  await page.goto("/login");
  await signIn(page, "wrong");
  await expect(page.getByText("Invalid login credentials")).toBeVisible();
});
