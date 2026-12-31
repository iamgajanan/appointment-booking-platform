import { expect, test } from "@playwright/test";
import { ADMIN } from "../support/fixtures.mjs";
import { SUPABASE_URL } from "./urls";

test("a visitor picks a plan and asks for a call, and an admin activates them", async ({ page, browser, request }) => {
  await request.post(`${SUPABASE_URL}/test/reset`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  for (const price of ["₹499", "₹999", "₹1,999"]) await expect(page.locator(".price", { hasText: price }).first()).toBeVisible();
  await expect(page.getByText(/free today|₹0/i)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/home-phone.png`, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: `${process.env.SHOTS}/home-desktop.png`, fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  if (process.env.SHOTS) await page.locator("#pricing").screenshot({ path: `${process.env.SHOTS}/pricing.png` });
  // The tour loads only when someone plays it.
  const tour = page.getByLabel("Tour of Appointly");
  expect(await tour.evaluate((video: HTMLVideoElement) => video.readyState)).toBe(0);
  for (const [file, type] of [["mp4", "video/mp4"], ["vtt", "text/vtt"], ["jpg", "image/jpeg"]]) {
    const response = await request.get(`/tour.${file}`);
    expect([response.status(), response.headers()["content-type"]]).toEqual([200, expect.stringContaining(type)]);
  }
  // Playwright's own browser cannot play MP4; an installed Chrome can.
  if (await tour.evaluate((video: HTMLVideoElement) => video.canPlayType('video/mp4; codecs="avc1.640028"') !== "")) {
    expect(await tour.evaluate(async (video: HTMLVideoElement) => { video.muted = true; await video.play(); video.pause(); return Math.round(video.duration); })).toBe(71);
  }
  expect(await tour.evaluate((video: HTMLVideoElement) => video.textTracks.length)).toBe(1);
  if (process.env.SHOTS) await page.locator("#tour").screenshot({ path: `${process.env.SHOTS}/tour.png` });
  await page.getByRole("link", { name: /Choose AI Agent/ }).click();
  await expect(page.getByRole("combobox", { name: /^Plan/ })).toHaveValue("ai");
  await expect(page.getByLabel("Website")).toBeHidden();
  await page.getByLabel("Your name").fill("Dr Meera");
  await page.getByRole("combobox", { name: /^Type of business/ }).selectOption("Dental clinic");
  await page.getByLabel("Phone number").fill("9876543210");
  await page.getByLabel("Business name").fill("Meera Dental");
  await page.getByLabel(/^Email/).fill("meera@example.com");
  await page.getByLabel("City").fill("Pune");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/enquiry.png`, fullPage: true });

  await page.getByRole("button", { name: "Request a call" }).click();
  await expect(page.getByText("Thank you! We have your details.")).toBeVisible();

  // The admin sees an inactive client and activates it.
  const admin = await (await browser.newContext()).newPage();
  await admin.goto("/login");
  await admin.getByLabel("Email address").fill(ADMIN.email);
  await admin.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await admin.getByRole("button", { name: /log in/i }).click();
  await admin.waitForURL(/\/admin/);
  await expect(admin.getByRole("link", { name: /Meera Dental/ })).toBeVisible();
  await admin.goto("/admin/new-clients");
  const card = admin.locator("article", { has: admin.getByRole("heading", { name: "Meera Dental" }) });
  await expect(card.getByText("Inactive")).toBeVisible();
  await card.getByRole("button", { name: "Mark as contacted" }).click();
  await expect(card.getByText("Inactive · contacted")).toBeVisible();
  if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/clients.png` });
  await card.getByRole("link", { name: "Activate" }).click();
  await expect(admin.getByLabel("Owner's email")).toHaveValue("meera@example.com");
  await expect(admin.getByRole("combobox", { name: /^Plan/ })).toHaveValue("ai");
  await admin.getByRole("button", { name: "Activate and send login link" }).click();
  await expect(admin.getByRole("heading", { name: "Meera Dental", level: 1 })).toBeVisible();
  await expect(admin.getByText(/Meera Dental added/)).toBeVisible();
  await admin.goto("/admin/new-clients");
  await expect(admin.getByText("Nobody is waiting")).toBeVisible();
});
