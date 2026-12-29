"use client";

import { BrandMark } from "@/components/brand";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { CategoryField } from "@/components/category-field";
import { describeCategory } from "@/lib/booking/business-type";
import { createClient } from "@/lib/supabase/client";
import { type Plan, PLAN_KEYS, PLANS } from "@/lib/plans";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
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
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
          <span className="flex items-center gap-2 text-lg font-bold tracking-[-0.7px]">
            <BrandMark /> appointly admin
          </span>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{email}</span>
            {ownsBusiness && <Link href="/dashboard" className={secondaryButton}>My dashboard</Link>}
            <button type="button" onClick={signOut} className={secondaryButton}>Sign out</button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 py-10 lg:px-10">
        <div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <h1 className="text-4xl font-bold tracking-[-0.02em]">Businesses</h1>
            <p className="mt-3 text-sm text-muted-foreground">{businesses.length} total, {businesses.filter((business) => !business.isActive).length} paused</p>
          </div>
          <button type="button" onClick={() => (showForm ? setShowForm(false) : openForm(null))} className={primaryButton}>{showForm ? "Close form" : "+ Add business"}</button>
        </div>

        {notice && (
          <p role={notice.failed ? "alert" : "status"} className={`mb-6 rounded-2xl border px-5 py-4 text-sm ${notice.failed ? "border-destructive/30 bg-destructive/8 text-destructive" : "border-border bg-accent text-primary"}`}>{notice.text}</p>
        )}

        {showForm && (
          <form key={activating?.id ?? "new"} ref={formRef} onSubmit={addBusiness} className="mb-8 rounded-xl border border-border bg-card p-6">
            <h2 className="text-xl font-semibold">{activating ? `Activate ${activating.businessName}` : "Add a business"}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{activating ? "Check the details. The owner then gets an email with a link to choose their password and sign in." : "The owner gets an email with a link to choose their password."}</p>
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
                <select value={form.plan} onChange={(event) => setForm({ ...form, plan: event.target.value })} className={inputClass}>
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
            <button type="submit" disabled={saving} className={`mt-6 ${primaryButton}`}>{saving ? "Saving…" : activating ? "Activate and send login link" : "Add and send invitation"}</button>
          </form>
        )}

        <NewClients clients={newClients} saving={saving} onActivate={openForm} onStatus={setStatus} />

        {newClients.length > 0 && <h2 className="mb-5 text-2xl font-semibold tracking-[-0.7px]">All businesses</h2>}
        {businesses.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">No businesses yet. Add your first one.</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {businesses.map((business) => (
              <article key={business.id} className="flex flex-col rounded-xl border border-border bg-card p-6">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-xl font-semibold">{business.name}</h2>
                  <Badge variant={business.isActive ? "success" : "warning"}>{business.isActive ? "Active" : "Paused"}</Badge>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{describeCategory(business.category)}</p>
                <p className="mt-4 text-sm">{business.ownerEmail}</p>
                <p className="mb-6 text-xs text-muted-foreground">{business.ownerHasSignedIn ? "Owner has signed in" : "Owner has not signed in yet"} · {PLANS[business.plan].name} plan</p>
                <div className="mt-auto grid gap-2">
                  <Link href={`/book/${business.slug}`} target="_blank" className={secondaryButton}>Booking page ↗</Link>
                  <button type="button" disabled={saving} onClick={() => sendLink(business)} className={secondaryButton}>Send login link</button>
                  <button type="button" disabled={saving} onClick={() => setPlanFor(business)} className={secondaryButton}>Change plan</button>
                  <button type="button" disabled={saving} onClick={() => setActive(business, !business.isActive)} className={secondaryButton}>{business.isActive ? "Pause bookings" : "Resume bookings"}</button>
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
