"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import "./globals.css";
import "./auth.css";

/** Shown when the root layout itself fails, so it renders its own document. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <title>Something went wrong — Appointly</title>
        <main className="auth-shell">
          <div className="auth-card">
            <div className="auth-heading">
              <h1>Something went wrong</h1>
              <p>We couldn&apos;t load Appointly. Try again in a moment.</p>
            </div>
            <div className="auth-form">
              <Button size="lg" onClick={() => retry()}>Try again</Button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
