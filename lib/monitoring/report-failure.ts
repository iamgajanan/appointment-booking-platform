import * as Sentry from "@sentry/nextjs";

type Details = { error?: unknown; code?: string | number };

/**
 * Reports a failure that the app handled, so it does not go unnoticed.
 * Pass a database error's code, never its message: that can contain customer details.
 */
export async function reportFailure(operation: string, { error, code }: Details = {}) {
  Sentry.captureException(error instanceof Error ? error : new Error(`${operation} failed`), {
    tags: { operation, ...(code === undefined ? {} : { code: String(code) }) },
  });
  // A serverless function can be frozen as soon as it responds, before the report is sent.
  await Sentry.flush(2_000);
}
