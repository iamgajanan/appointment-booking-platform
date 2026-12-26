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
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto(`/dashboard/business/${BUSINESS.id}/appointments`);
    await expect(page.getByText("Asha Rao").first()).toBeVisible();
  });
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
