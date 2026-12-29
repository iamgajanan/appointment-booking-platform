import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { StatusPage } from "@/components/status-page";

export const metadata: Metadata = { title: "Page not found — Appointly" };

export default function NotFound() {
  return (
    <StatusPage title="Page not found" message="This page doesn't exist, or you don't have access to it.">
      <Link href="/" className={buttonVariants({ size: "lg" })}>Go to the homepage</Link>
    </StatusPage>
  );
}
