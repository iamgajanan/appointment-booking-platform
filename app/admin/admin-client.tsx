"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { CategoryField } from "@/components/category-field";
import { describeCategory } from "@/lib/booking/business-type";
import { createClient } from "@/lib/supabase/client";
import { type Plan, PLAN_KEYS, PLANS } from "@/lib/plans";
import { NewClients, type NewClient } from "./new-clients";
import { BotKey, BusinessPlan } from "./plan-settings";

export type AdminBusiness = {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  isActive: boolean;
  plan: Plan;
  whatsAppInstance: string | null;
  ownerEmail: string;
  ownerHasSignedIn: boolean;
};

const EMPTY_FORM = { plan: "basic", name: "", category: "", phone: "", timezone: "Asia/Kolkata", ownerName: "", ownerEmail: "" };
const FIELDS = [
  ["name", "Business name", "text", true],
  ["phone", "Business phone", "tel", false],
  ["ownerName", "Owner's name", "text", true],
  ["ownerEmail", "Owner's email", "email", true],
] as const;
const inputClass = "w-full rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-base font-normal text-[#17221d]";
const buttonClass = "rounded-full border border-[#dce5d8] bg-white px-4 py-3 text-center text-sm font-semibold text-[#17221d] hover:bg-[#f3f8f0] disabled:opacity-60";
const darkButtonClass = "rounded-full bg-[#17221d] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2b4035] disabled:opacity-60";

async function send(url: string, method: string, body?: object) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Something went wrong. Please try again.");
  return result;
}

export default function AdminClient({ email, businesses, newClients, ownsBusiness, botKey }: { email: string; businesses: AdminBusiness[]; newClients: NewClient[]; ownsBusiness: boolean; botKey: React.ComponentProps<typeof BotKey>["status"] }) {
  const router = useRouter();
  const [planFor, setPlanFor] = useState<AdminBusiness | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [activating, setActivating] = useState<NewClient | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (activating) formRef.current?.scrollIntoView({ block: "start" });
  }, [activating]);

  async function run(action: () => Promise<string>) {
    setSaving(true);
    setNotice(null);
    try {
      setNotice({ text: await action(), failed: false });
      router.refresh();
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : "Something went wrong. Please try again.", failed: true });
    } finally {
      setSaving(false);
    }
  }

  function openForm(client: NewClient | null) {
    setActivating(client);
    setForm(client ? { ...EMPTY_FORM, plan: client.plan ?? "basic", name: client.businessName, category: client.businessType, phone: client.phone, ownerName: client.name, ownerEmail: client.email } : EMPTY_FORM);
    setNotice(null);
    setShowForm(true);
  }

  function setStatus(client: NewClient, status: "waiting" | "contacted" | "declined") {
    if (status === "declined" && !window.confirm(`Remove ${client.businessName} from this list?`)) return;
    void run(async () => {
      await send(`/api/admin/enquiries/${client.id}`, "PATCH", { status });
      return status === "contacted" ? `${client.businessName} is marked as contacted.` : status === "waiting" ? `${client.businessName} is waiting again.` : `${client.businessName} is off the list.`;
    });
  }

  function addBusiness(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const { emailSent } = await send("/api/admin/businesses", "POST", { ...form, enquiryId: activating?.id });
      const { name, ownerEmail } = form;
      const done = activating ? "is active" : "added";
      setForm(EMPTY_FORM);
      setActivating(null);
      setShowForm(false);
      return emailSent
        ? `${name} ${done}. We emailed ${ownerEmail}.`
        : `${name} ${done}, but the email to ${ownerEmail} could not be sent. Use "Send login link" to try again.`;
    });
  }

  function setActive(business: AdminBusiness, isActive: boolean) {
    if (!isActive && !window.confirm(`Pause ${business.name}? Customers won't be able to book until you resume it. Existing appointments stay.`)) return;
    void run(async () => {
      await send(`/api/admin/businesses/${business.id}`, "PATCH", { isActive });
      return isActive ? `${business.name} is taking bookings again.` : `${business.name} is paused.`;
    });
  }

  function sendLink(business: AdminBusiness) {
    void run(async () => {
      await send(`/api/admin/businesses/${business.id}/access-link`, "POST");
      return `Login link sent to ${business.ownerEmail}.`;
    });
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#18221d]">
      <header className="border-b border-[#e5e9e2] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
          <span className="flex items-center gap-2 text-lg font-bold tracking-[-0.7px]">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d6edcf] text-[#456c4b]">✳</span> appointly admin
          </span>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-[#66736a] sm:inline">{email}</span>
            {ownsBusiness && <Link href="/dashboard" className={buttonClass}>My dashboard</Link>}
            <button type="button" onClick={signOut} className={buttonClass}>Sign out</button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
        <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <h1 className="text-4xl font-semibold tracking-[-1.8px]">Businesses</h1>
            <p className="mt-3 text-sm text-[#66736a]">{businesses.length} total, {businesses.filter((business) => !business.isActive).length} paused</p>
          </div>
          <button type="button" onClick={() => (showForm ? setShowForm(false) : openForm(null))} className={darkButtonClass}>{showForm ? "Close form" : "+ Add business"}</button>
        </div>

        {notice && (
          <p role={notice.failed ? "alert" : "status"} className={`mb-6 rounded-2xl border px-5 py-4 text-sm ${notice.failed ? "border-[#f1c8c8] bg-[#fff0f0] text-[#a53d3d]" : "border-[#cfe1c9] bg-[#edf6e9] text-[#315c39]"}`}>{notice.text}</p>
        )}

        {showForm && (
          <form key={activating?.id ?? "new"} ref={formRef} onSubmit={addBusiness} className="mb-8 rounded-3xl border border-[#e2e9df] bg-white p-6">
            <h2 className="text-xl font-semibold">{activating ? `Activate ${activating.businessName}` : "Add a business"}</h2>
            <p className="mt-2 text-sm text-[#66736a]">{activating ? "Check the details. The owner then gets an email with a link to choose their password and sign in." : "The owner gets an email with a link to choose their password."}</p>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              {FIELDS.map(([field, label, type, required]) => (
                <label key={field} className="grid gap-2 text-xs font-bold text-[#536358]">
                  {label}{required ? "" : " (optional)"}
                  <input type={type} required={required} value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} className={inputClass} />
                </label>
              ))}
              <CategoryField value={form.category} onChange={(category) => setForm({ ...form, category })} labelClass="grid gap-2 text-xs font-bold text-[#536358]" inputClass={inputClass} />
              <label className="grid content-start gap-2 text-xs font-bold text-[#536358]">
                Plan
                <select value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} className={inputClass}>
                  {PLAN_KEYS.map((plan) => <option key={plan} value={plan}>{PLANS[plan].name}</option>)}
                </select>
              </label>
              <label className="grid gap-2 text-xs font-bold text-[#536358]">
                Timezone
                <select value={form.timezone} onChange={(event) => setForm({ ...form, timezone: event.target.value })} className={inputClass}>
                  <option>Asia/Kolkata</option><option>Asia/Dubai</option><option>Europe/London</option><option>America/New_York</option>
                </select>
              </label>
            </div>
            <button type="submit" disabled={saving} className={`mt-6 ${darkButtonClass}`}>{saving ? "Saving…" : activating ? "Activate and send login link" : "Add and send invitation"}</button>
          </form>
        )}

        <NewClients clients={newClients} saving={saving} onActivate={openForm} onStatus={setStatus} />

        {newClients.length > 0 && <h2 className="mb-5 text-2xl font-semibold tracking-[-0.7px]">All businesses</h2>}
        {businesses.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-[#ccd9c8] bg-white px-6 py-16 text-center">No businesses yet. Add your first one.</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {businesses.map((business) => (
              <article key={business.id} className="flex flex-col rounded-3xl border border-[#e2e9df] bg-white p-6">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl font-semibold">{business.name}</h2>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${business.isActive ? "bg-[#edf6e9] text-[#315c39]" : "bg-[#fff3d9] text-[#7a5410]"}`}>{business.isActive ? "Active" : "Paused"}</span>
                </div>
                <p className="mt-1 text-sm text-[#66736a]">{describeCategory(business.category)}</p>
                <p className="mt-4 text-sm">{business.ownerEmail}</p>
                <p className="mb-6 text-xs text-[#66736a]">{business.ownerHasSignedIn ? "Owner has signed in" : "Owner has not signed in yet"} · {PLANS[business.plan].name} plan</p>
                <div className="mt-auto grid gap-2">
                  <Link href={`/book/${business.slug}`} target="_blank" className={buttonClass}>Booking page ↗</Link>
                  <button type="button" disabled={saving} onClick={() => sendLink(business)} className={buttonClass}>Send login link</button>
                  <button type="button" disabled={saving} onClick={() => setPlanFor(business)} className={buttonClass}>Change plan</button>
                  <button type="button" disabled={saving} onClick={() => setActive(business, !business.isActive)} className={buttonClass}>{business.isActive ? "Pause bookings" : "Resume bookings"}</button>
                </div>
              </article>
            ))}
          </div>
        )}
        <BotKey status={botKey} />
      </section>
      {planFor && <BusinessPlan business={planFor} onSaved={(text) => { setPlanFor(null); void run(async () => text); }} onClose={() => setPlanFor(null)} />}
    </main>
  );
}
