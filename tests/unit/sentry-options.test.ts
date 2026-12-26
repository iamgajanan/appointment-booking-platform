import type { ErrorEvent } from "@sentry/nextjs";
import { expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, sentryOptions } from "@/lib/monitoring/sentry-options";

it("removes customer details from events", () => {
  const event = scrubEvent({
    type: undefined,
    request: {
      method: "POST",
      url: "https://app.example.com/dashboard?email=asha@example.com",
      query_string: "email=asha@example.com",
      data: { customerPhone: "9876543210" },
      headers: { cookie: "session=secret" },
      cookies: { session: "secret" },
    },
    user: { id: "user-1", email: "owner@example.com", ip_address: "1.1.1.1" },
  } as ErrorEvent);
  expect(event.request).toEqual({ method: "POST", url: "https://app.example.com/dashboard" });
  expect(event.user).toEqual({ id: "user-1" });
});

it("removes the token from manage links", () => {
  const event = scrubEvent({ type: undefined, transaction: "/manage/id.signature", request: { url: "https://app.example.com/api/public/manage/id.signature" } } as ErrorEvent);
  expect(event.transaction).toBe("/manage/[token]");
  expect(event.request?.url).toBe("https://app.example.com/api/public/manage/[token]");
});

it("removes customer details from breadcrumbs", () => {
  expect(scrubBreadcrumb({ category: "console", message: "asha@example.com" })).toBeNull();
  expect(scrubBreadcrumb({ category: "ui.input" })).toBeNull();
  expect(scrubBreadcrumb({ category: "fetch", data: { url: "/api/x?phone=98765", status_code: 200 } })?.data)
    .toEqual({ url: "/api/x", status_code: 200 });
});

it("stays off when no DSN is configured", () => {
  expect(sentryOptions.enabled).toBe(false);
});
