"use client";

import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import "../auth.css";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
    if (signInError) { setLoading(false); setError(signInError.message); return; }
    // The button stays busy until the dashboard replaces this page.
    router.replace("/dashboard");
  }

  return (
    <main className="auth-shell"><div className="auth-card">
      <Link href="/" className="flex w-fit items-center gap-2.5 font-heading text-2xl font-bold tracking-[-0.02em]"><BrandMark /> appointly</Link>
      <div className="auth-heading"><h1>Welcome back</h1><p>Sign in to manage your appointments and businesses.</p></div>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required /></label>
        <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••" required /></label>
        <div className="auth-row"><label className="check"><input type="checkbox" /> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button size="lg" type="submit" disabled={loading}>{loading ? <><span aria-hidden className="spinner" /> Signing in…</> : "Log in"}</Button>
      </form>
      <p className="auth-bottom">New to appointly? <Link href="/signup">Get started</Link></p>
      <Link href="/" className="back-link">← Back to website</Link>
    </div></main>
  );
}
