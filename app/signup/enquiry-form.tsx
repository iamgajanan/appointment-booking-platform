"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { BUSINESS_TYPES } from "@/lib/booking/business-type";
import { type Plan, PLAN_KEYS, PLANS } from "@/lib/plans";

export default function EnquiryForm({ initialPlan }: { initialPlan: Plan | "" }) {
  const [state, setState] = useState<"ready" | "sending" | "sent">("ready");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details = Object.fromEntries(new FormData(event.currentTarget));
    setState("sending");
    setError("");
    try {
      const response = await fetch("/api/public/enquiries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(details) });
      if (response.ok) return setState("sent");
      setError((await response.json().catch(() => null))?.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("We couldn't reach Appointly. Check your connection and try again.");
    }
    setState("ready");
  }

  if (state === "sent") return <p role="status" className="rounded-xl bg-accent px-4 py-4 text-sm leading-relaxed text-primary"><strong>Thank you! We have your details.</strong><br />We&apos;ll call you to set everything up. When your account is ready, you get an email to choose your password.</p>;

  return (
    <form onSubmit={submit} className="auth-form">
      <label>Your name<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>Business name<input name="businessName" required maxLength={120} autoComplete="organization" /></label>
      <label>Type of business
        <select name="businessType" required defaultValue="">
          <option value="" disabled>Choose one</option>
          {BUSINESS_TYPES.map((type) => <option key={type}>{type}</option>)}
        </select>
      </label>
      <label>Phone number<input name="phone" type="tel" required maxLength={32} autoComplete="tel" /></label>
      <label>Email, for your login<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>City<input name="city" required maxLength={60} autoComplete="address-level2" /></label>
      <label>Plan
        <select name="plan" defaultValue={initialPlan}>
          <option value="">Not sure yet</option>
          {PLAN_KEYS.map((plan) => <option key={plan} value={plan}>{PLANS[plan].name}</option>)}
        </select>
      </label>
      <div hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={state === "sending"} size="lg">{state === "sending" ? "Sending…" : "Request a call"}</Button>
    </form>
  );
}
