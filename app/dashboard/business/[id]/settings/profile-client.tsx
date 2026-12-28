"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { CategoryField } from "@/components/category-field";
import { cardClass, failure, inputClass, labelClass, Notice, type NoticeState, PageHeader, primaryButton, sendJson } from "@/components/dashboard/ui";

type Business = {
  id: string;
  name: string;
  category: string | null;
  timezone: string;
  phone: string | null;
  whatsapp_number: string | null;
  address: string | null;
  description: string | null;
};

const FIELDS = [
  ["name", "Business name", "Pashan Dental Studio", "text"],
  ["phone", "Phone", "+91 98765 43210", "tel"],
  ["whatsappNumber", "WhatsApp number", "+91 98765 43210", "tel"],
  ["address", "Address", "Pashan, Pune", "text"],
] as const;
const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York"];

export default function ProfileClient({ business }: { business: Business }) {
  const router = useRouter();
  const [details, setDetails] = useState({
    name: business.name, category: business.category ?? "", phone: business.phone ?? "", whatsappNumber: business.whatsapp_number ?? "",
    timezone: business.timezone, address: business.address ?? "", description: business.description ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const timezones = TIMEZONES.includes(business.timezone) ? TIMEZONES : [business.timezone, ...TIMEZONES];

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/businesses/${business.id}`, "PATCH", details);
      setNotice({ text: `Business profile saved.${details.category !== (business.category ?? "") ? " Now open Services and choose \"Use common services\", so customers are offered the right ones." : ""}`, failed: false });
      // The sidebar shows the name too.
      router.refresh();
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Business profile" description="Your business details. Customers see your name and type of business, and your phone number if they need to contact you." />
      <Notice notice={notice} />
      <form onSubmit={save} className={`${cardClass} grid gap-4 md:grid-cols-2`}>
        {FIELDS.map(([field, label, placeholder, type]) => (
          <label key={field} className={labelClass}>{label}<input type={type} required={field === "name"} maxLength={type === "tel" ? 32 : 120} value={details[field]} onChange={(event) => setDetails({ ...details, [field]: event.target.value })} placeholder={placeholder} className={inputClass} /></label>
        ))}
        <CategoryField value={details.category} onChange={(category) => setDetails({ ...details, category })} labelClass={labelClass} inputClass={inputClass} />
        <label className={labelClass}>Timezone<select value={details.timezone} onChange={(event) => setDetails({ ...details, timezone: event.target.value })} className={inputClass}>{timezones.map((timezone) => <option key={timezone}>{timezone}</option>)}</select></label>
        <label className={`${labelClass} md:col-span-2`}>Description<textarea rows={4} maxLength={2000} value={details.description} onChange={(event) => setDetails({ ...details, description: event.target.value })} placeholder="Tell customers about your business" className={inputClass} /></label>
        <div><button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save profile"}</button></div>
      </form>
    </>
  );
}
