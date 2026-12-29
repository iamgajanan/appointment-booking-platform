import { BrandMark } from "@/components/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { isPlan } from "@/lib/plans";
import { CONTACT_EMAIL } from "@/lib/site";
import "../auth.css";
import EnquiryForm from "./enquiry-form";

export const metadata: Metadata = { title: "Get started — Appointly" };

export default async function GetStartedPage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const { plan } = await searchParams;
  return (
    <main className="auth-shell"><div className="auth-card">
      <Link href="/" className="flex w-fit items-center gap-2.5 font-heading text-2xl font-bold tracking-[-0.02em]"><BrandMark /> appointly</Link>
      <div className="auth-heading">
        <h1>Get started</h1>
        <p>Tell us about your business. We&apos;ll call you, show you how it works and set it up with you.</p>
      </div>
      <EnquiryForm initialPlan={isPlan(plan) ? plan : ""} />
      <p className="legal-note mt-4">Prefer email? Write to <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. See our <Link className="underline" href="/privacy">privacy policy</Link>.</p>
      <p className="auth-bottom">Already have a login? <Link href="/login">Log in</Link></p><Link href="/" className="back-link">← Back to website</Link>
    </div></main>
  );
}
