"use client";

import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { FormEvent, useState } from "react";
import "../auth.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage(""); setLoading(true);
    try {
      const response = await fetch("/api/public/password-reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      if (!response.ok) { setError((await response.json()).error); return; }
      setMessage("If this email has a login, a link to choose a new password is on its way. Check your spam folder too.");
    } catch { setError("Something went wrong. Please try again."); } finally { setLoading(false); }
  }

  return (
    <main className="auth-shell"><div className="auth-card">
      <Link href="/" className="flex w-fit items-center gap-2.5 font-heading text-2xl font-bold tracking-[-0.02em]"><BrandMark /> appointly</Link>
      <div className="auth-heading"><h1>Reset your password</h1><p>Enter your email and we’ll help you get back in.</p></div>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required /></label>
        {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-success" role="status">{message}</p>}
        <Button size="lg" type="submit" disabled={loading}>{loading ? "Sending…" : "Send reset link"}</Button>
      </form>
      <p className="auth-bottom">Remember your password? <Link href="/login">Log in</Link></p><Link href="/" className="back-link">← Back to website</Link>
    </div></main>
  );
}
