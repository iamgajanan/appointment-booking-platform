"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { CategoryField } from "@/components/category-field";
import { cardClass, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, sendJson } from "@/components/dashboard/ui";
import type { NewClient } from "@/lib/admin/clients";
import { PLAN_KEYS, PLANS } from "@/lib/plans";

const FIELDS = [
  ["name", "Business name", "text", true],
  ["phone", "Business phone", "tel", false],
  ["ownerName", "Owner's name", "text", true],
  ["ownerEmail", "Owner's email", "email", true],
] as const;

/** Adds a client, or activates one who asked on the website. */
export function ClientForm({ enquiry }: { enquiry: NewClient | null }) {
  const router = useRouter();
  const [form, setForm] = useState({
    plan: enquiry?.plan ?? "basic", name: enquiry?.businessName ?? "", category: enquiry?.businessType ?? "", phone: enquiry?.phone ?? "",
    timezone: "Asia/Kolkata", ownerName: enquiry?.name ?? "", ownerEmail: enquiry?.email ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const { business, emailSent } = await sendJson("/api/admin/businesses", "POST", { ...form, enquiryId: enquiry?.id });
      router.push(`/admin/clients/${business.id}?added=${emailSent ? "1" : "no-email"}`);
      router.refresh();
    } catch (error) {
      setNotice(failure(error));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className={`${cardClass} max-w-3xl`}>
      <p className={`text-sm ${mutedText}`}>{enquiry ? "Check the details. The owner then gets an email with a link to choose their password and sign in." : "The owner gets an email with a link to choose their password."}</p>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {FIELDS.map(([field, label, type, required]) => (
          <label key={field} className={labelClass}>
            {label}{required ? "" : " (optional)"}
            <input type={type} required={required} value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} className={inputClass} />
          </label>
        ))}
        <CategoryField value={form.category} onChange={(category) => setForm({ ...form, category })} labelClass={labelClass} inputClass={inputClass} />
        <label className={labelClass}>
          Plan
          <select value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value as typeof form.plan })} className={inputClass}>
            {PLAN_KEYS.map((plan) => <option key={plan} value={plan}>{PLANS[plan].name}</option>)}
          </select>
        </label>
        <label className={labelClass}>
          Timezone
          <select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} className={inputClass}>
            <option>Asia/Kolkata</option><option>Asia/Dubai</option><option>Europe/London</option><option>America/New_York</option>
          </select>
        </label>
      </div>
      <div className="mt-6"><Notice notice={notice} /></div>
      <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : enquiry ? "Activate and send login link" : "Add and send invitation"}</button>
    </form>
  );
}
