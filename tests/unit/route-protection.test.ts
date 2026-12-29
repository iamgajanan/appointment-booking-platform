import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isProtectedPath } from "@/lib/supabase/proxy";

// Adding a route? List it here only if visitors may open it without signing in.
const PUBLIC_ROUTES = [
  "/",
  // Checks its own key.
  "/api/bot/whatsapp",
  "/api/cron/appointment-reminders",
  "/api/public/appointments",
  "/api/public/availability",
  "/api/public/enquiries",
  "/api/public/manage/[token]",
  "/api/public/password-reset",
  "/auth/confirm",
  "/book/[slug]",
  "/forgot-password",
  "/login",
  "/manage/[token]",
  "/privacy",
  "/reset-password",
  "/signup",
  "/terms",
];

const routes = readdirSync("app", { recursive: true, encoding: "utf8" })
  .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file))
  .map((file) => `/${file.replace(/\/?(page\.tsx|route\.ts)$/, "")}`);

describe("route protection", () => {
  it("leaves only the intended routes public", () => {
    expect(routes.filter((route) => !isProtectedPath(route)).sort()).toEqual(PUBLIC_ROUTES);
  });

  it("does not protect lookalike paths", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/dashboard/business/1")).toBe(true);
    expect(isProtectedPath("/admin")).toBe(true);
    expect(isProtectedPath("/api/admin/businesses")).toBe(true);
    expect(isProtectedPath("/dashboards")).toBe(false);
  });
});
