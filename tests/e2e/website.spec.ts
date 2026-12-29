import { expect, test } from "@playwright/test";

test("a visitor sees prices, picks a plan and asks for a call", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const price of ["₹499", "₹999", "₹1,999"]) await expect(page.locator(".price", { hasText: price }).first()).toBeVisible();
  await expect(page.getByText(/free today|₹0/i)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SHOTS) await page.locator("#pricing").screenshot({ path: `${process.env.SHOTS}/pricing.png` });
  await page.getByRole("link", { name: /Choose AI Agent/ }).click();
  await expect(page.getByRole("combobox", { name: /^Plan/ })).toHaveValue("ai");
  await expect(page.getByLabel("Website")).toBeHidden();
  await page.getByLabel("Your name").fill("Dr Meera");
  await page.getByRole("combobox", { name: /^Type of business/ }).selectOption("Dental clinic");
  await page.getByLabel("Phone number").fill("9876543210");
  await page.getByLabel("City").fill("Pune");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/enquiry.png`, fullPage: true });

  // No email is set up in tests, so they are told how to reach us instead of losing what they typed.
  await page.getByRole("button", { name: "Request a call" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Please write to" })).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveValue("Dr Meera");

  await page.route("**/api/public/enquiries", (route) => route.fulfill({ status: 201, json: { received: true } }));
  await page.getByRole("button", { name: "Request a call" }).click();
  await expect(page.getByText("Thank you! We have your details.")).toBeVisible();
});
