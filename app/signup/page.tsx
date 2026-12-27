import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/site";
import "../auth.css";

export const metadata: Metadata = { title: "Get started — Appointly" };

export default function GetStartedPage() {
  return (
    <main className="auth-shell"><div className="auth-card">
      <Link href="/" className="brand"><span className="brand-mark">✳</span> appointly</Link>
      <div className="auth-heading">
        <h1>Get started</h1>
        <p>We set up each business ourselves. Email us your business name, what you do and your phone number, and we&apos;ll send you a login.</p>
      </div>
      <div className="auth-form">
        <a className="button button-dark" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Appointly for my business")}`}>Email us ↗</a>
        <p className="legal-note">Or write to {CONTACT_EMAIL}.</p>
      </div>
      <p className="auth-bottom">Already have a login? <Link href="/login">Log in</Link></p><Link href="/" className="back-link">← Back to website</Link>
    </div></main>
  );
}
