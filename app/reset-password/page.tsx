"use client";

import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import "../auth.css";

export default function ResetPasswordPage() {
  const router = useRouter();
  const supabase = createClient();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const tokenUsed = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    setLoading(true);
    // The emailed token works once, so use it only when the form is sent: email scanners open links too.
    const link = new URLSearchParams(window.location.hash.slice(1));
    const token = link.get("token");
    if (token && !tokenUsed.current) {
      const { error: linkError } = await supabase.auth.verifyOtp({ token_hash: token, type: link.get("kind") === "invite" ? "invite" : "recovery" });
      if (linkError) { setLoading(false); setError("This link has expired or was already used. Ask for a new one below."); return; }
      tokenUsed.current = true;
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) { setLoading(false); setError(updateError.name === "AuthSessionMissingError" ? "Open the link in your email again, or ask for a new one below." : updateError.message); return; }
    await supabase.auth.signOut({ scope: "others" });
    router.replace("/dashboard");
  }

  return (
    <main className="auth-shell"><div className="auth-card">
      <Link href="/" className="flex w-fit items-center gap-2.5 font-heading text-2xl font-bold tracking-[-0.02em]"><BrandMark /> appointly</Link>
      <div className="auth-heading"><h1>Choose your password</h1><p>Use at least 8 characters, and one you have not used elsewhere.</p></div>
      <form className="auth-form" onSubmit={handleSubmit}>
        <label>New password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} autoComplete="new-password" required /></label>
        <label>Confirm password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} autoComplete="new-password" required /></label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <Button size="lg" type="submit" disabled={loading}>{loading ? <><span aria-hidden className="spinner" /> Saving…</> : "Save password"}</Button>
      </form>
      <p className="auth-bottom"><Link href="/forgot-password">Send me a new link</Link> · <Link href="/login">Log in</Link></p>
    </div></main>
  );
}
