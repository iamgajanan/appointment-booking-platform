import type { ErrorEvent, Breadcrumb } from "@sentry/nextjs";

/** Removes query strings, and the token in /manage links, which would let its reader change an appointment. */
function cleanUrl(url: string) {
  return url.split(/[?#]/)[0].replace(/\/manage\/[^/]+/, "/manage/[token]");
}

/**
 * Dashboard URLs can hold customer names, emails and phone numbers as filters,
 * and booking requests hold them in the body. None of that may leave the app.
 */
export function scrubEvent<T extends ErrorEvent>(event: T): T {
  if (event.request) {
    const { method, url } = event.request;
    event.request = { method, url: url ? cleanUrl(url) : undefined };
  }
  if (event.transaction) event.transaction = cleanUrl(event.transaction);
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  return event;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  // Console output and typed input can repeat customer details.
  if (breadcrumb.category === "console" || breadcrumb.category?.startsWith("ui.")) return null;
  if (breadcrumb.data) {
    for (const key of ["url", "from", "to"]) {
      const value = breadcrumb.data[key];
      if (typeof value === "string") breadcrumb.data[key] = cleanUrl(value);
    }
    delete breadcrumb.data["http.query"];
    delete breadcrumb.data["url.query"];
  }
  return breadcrumb;
}

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

/** Errors only: no tracing, session replay or logs. Without a DSN the SDK does nothing. */
export const sentryOptions = {
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  // The SDK collects all of these by default.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
  },
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
};
