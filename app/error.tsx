"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { StatusPage } from "@/components/status-page";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : undefined;

  useEffect(() => {
    // Errors with a digest came from the server, where instrumentation.ts already reported them.
    if (!digest) Sentry.captureException(error);
  }, [error, digest]);

  return (
    <StatusPage
      title="Something went wrong"
      message="We couldn't load this page. Try again in a moment."
      reference={digest}
    >
      <Button size="lg" onClick={() => retry()}>Try again</Button>
    </StatusPage>
  );
}
