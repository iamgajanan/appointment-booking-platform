"use client";

import { FormEvent, useState } from "react";

export type Closure = { id: string; starts_on: string; ends_on: string; reason: string | null };

const inputClass = "rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-sm font-normal outline-none focus:border-[#91b18f]";
const emptyForm = { startsOn: "", endsOn: "", reason: "" };

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export default function ClosuresSection({ businessId, initialClosures }: { businessId: string; initialClosures: Closure[] }) {
  const [closures, setClosures] = useState(initialClosures);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function addClosure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setMessage(""); setError("");
    try {
      const response = await fetch(`/api/businesses/${businessId}/closures`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Unable to save the day off"); return; }
      setClosures((current) => [...current, result.closure as Closure].sort((a, b) => a.starts_on.localeCompare(b.starts_on)));
      setForm(emptyForm);
      const count = result.existingBookings as number;
      setMessage(count
        ? `Day off saved. ${count} existing booking${count === 1 ? " falls" : "s fall"} on these dates and ${count === 1 ? "is" : "are"} not cancelled. Contact those customers.`
        : "Day off saved. Customers can no longer book these dates.");
    } catch { setError("Unable to save the day off."); }
    finally { setSaving(false); }
  }

  async function removeClosure(closureId: string) {
    setSaving(true); setMessage(""); setError("");
    try {
      const response = await fetch(`/api/businesses/${businessId}/closures/${closureId}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Unable to remove the day off"); return; }
      setClosures((current) => current.filter((closure) => closure.id !== closureId));
      setMessage("Day off removed. Customers can book it again.");
    } catch { setError("Unable to remove the day off."); }
    finally { setSaving(false); }
  }

  return (
    <section aria-labelledby="closures-heading" className="mt-8 rounded-3xl border border-[#e2e9df] bg-white p-6 shadow-[0_20px_70px_rgba(50,75,55,0.05)]">
      <h2 id="closures-heading" className="text-xl font-semibold">Holidays and days off</h2>
      <p className="mt-1 text-sm text-[#8a978d]">Customers can&apos;t book these dates. They will see the reason if you add one.</p>
      {message && <p role="status" className="mt-4 rounded-2xl border border-[#cfe3c9] bg-[#eef8ea] px-5 py-4 text-sm text-[#4f7d54]">{message}</p>}
      {error && <p role="alert" className="mt-4 rounded-2xl border border-[#f1c8c8] bg-[#fff0f0] px-5 py-4 text-sm text-[#a53d3d]">{error}</p>}
      <form onSubmit={addClosure} className="mt-5 grid items-end gap-4 md:grid-cols-[1fr_1fr_2fr_auto]">
        <label className="grid gap-2 text-xs font-bold text-[#536358]">First day<input type="date" required value={form.startsOn} onChange={(event) => setForm({ ...form, startsOn: event.target.value })} className={inputClass} /></label>
        <label className="grid gap-2 text-xs font-bold text-[#536358]">Last day (optional)<input type="date" min={form.startsOn} value={form.endsOn} onChange={(event) => setForm({ ...form, endsOn: event.target.value })} className={inputClass} /></label>
        <label className="grid gap-2 text-xs font-bold text-[#536358]">Reason (optional)<input maxLength={120} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Diwali" className={inputClass} /></label>
        <button disabled={saving} className="rounded-full bg-[#17221d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : "Add day off"}</button>
      </form>
      {closures.length > 0 && <ul className="mt-6 grid gap-2">
        {closures.map((closure) => {
          const dates = closure.starts_on === closure.ends_on ? formatDate(closure.starts_on) : `${formatDate(closure.starts_on)} – ${formatDate(closure.ends_on)}`;
          return <li key={closure.id} className="flex items-center justify-between gap-3 rounded-2xl border border-[#e7ede3] bg-[#fbfcfa] px-4 py-3 text-sm">
            <span><strong>{dates}</strong>{closure.reason && <span className="text-[#6d7b70]"> · {closure.reason}</span>}</span>
            <button type="button" disabled={saving} onClick={() => removeClosure(closure.id)} aria-label={`Remove day off ${dates}`} className="rounded-lg px-3 py-2 text-xs font-bold text-[#a35b5b] hover:bg-[#fff0f0] disabled:opacity-50">Remove</button>
          </li>;
        })}
      </ul>}
    </section>
  );
}
