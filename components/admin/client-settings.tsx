"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { CategoryField } from "@/components/category-field";
import { cardClass, dangerButton, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
import type { Client } from "@/lib/admin/clients";
import { formatDate } from "@/lib/format";
import { includesWhatsApp, PLAN_OFFERS, PLANS } from "@/lib/plans";
import { BusinessPlan } from "./plan-settings";

type Props = { client: Client; added: "yes" | "no-email" | null };

/** Everything the admin can change for one client. */
export function ClientSettings({ client, added }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState({ name: client.name, ownerName: client.ownerName ?? "", category: client.category ?? "", phone: client.phone ?? "" });
  const [account, setAccount] = useState({ paidUntil: client.paidUntil ?? "", note: client.note ?? "" });
  const [choosingPlan, setChoosingPlan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(
    added === "yes" ? { text: `${client.name} added. We emailed ${client.ownerEmail}.`, failed: false }
      : added ? { text: `${client.name} added, but the email to ${client.ownerEmail} could not be sent. Use "Send login link" to try again.`, failed: true } : null);
  const url = `/api/admin/businesses/${client.id}`;

  async function run(action: () => Promise<string>) {
    setSaving(true);
    setNotice(null);
    try {
      setNotice({ text: await action(), failed: false });
      router.refresh();
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
      window.scrollTo({ top: 0 });
    }
  }

  const save = (event: FormEvent, body: object, done: string) => { event.preventDefault(); void run(async () => { await sendJson(url, "PATCH", body); return done; }); };

  function setActive(isActive: boolean) {
    if (!isActive && !window.confirm(`Pause ${client.name}? Customers won't be able to book until you resume it. Existing appointments stay.`)) return;
    void run(async () => { await sendJson(url, "PATCH", { isActive }); return isActive ? `${client.name} is taking bookings again.` : `${client.name} is paused.`; });
  }

  const facts = [
    ["Bookings in 30 days", String(client.bookings30)],
    ["Bookings in total", String(client.bookingsTotal)],
    ["Last booking", client.lastBooking ? formatDate(client.lastBooking, "Asia/Kolkata") : "None yet"],
  ];

  return (
    <>
      <Notice notice={notice} />
      <dl className="mb-5 grid overflow-hidden rounded-xl border border-border bg-card max-sm:divide-y sm:grid-cols-3 divide-border sm:divide-x">
        {facts.map(([label, value]) => <div key={label} className="px-5 py-4 max-sm:flex max-sm:items-baseline max-sm:justify-between"><dt className={`text-sm ${mutedText}`}>{label}</dt><dd className="font-heading text-2xl font-semibold">{value}</dd></div>)}
      </dl>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="grid gap-5">
          <form onSubmit={(event) => save(event, { profile }, "Details saved.")} className={cardClass}>
            <h2 className="text-xl font-semibold">Details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>Business name<input required maxLength={120} value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} className={inputClass} /></label>
              <label className={labelClass}>Owner&apos;s name<input required maxLength={80} value={profile.ownerName} onChange={(event) => setProfile({ ...profile, ownerName: event.target.value })} className={inputClass} /></label>
              <label className={labelClass}>Business phone<input type="tel" maxLength={32} value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className={inputClass} /></label>
              <CategoryField value={profile.category} onChange={(category) => setProfile({ ...profile, category })} labelClass={labelClass} inputClass={inputClass} />
            </div>
            <button type="submit" disabled={saving} className={`mt-5 ${primaryButton}`}>Save details</button>
          </form>

          <form onSubmit={(event) => save(event, { account }, "Payment details saved.")} className={cardClass}>
            <h2 className="text-xl font-semibold">Payment and notes</h2>
            <p className={`mt-1 text-sm ${mutedText}`}>Only you see this. Appointly does not collect the money, and nothing pauses by itself: the dashboard reminds you a week before.</p>
            <div className="mt-4 grid gap-4">
              <label className={`${labelClass} sm:max-w-60`}>Paid until<input type="date" value={account.paidUntil} onChange={(event) => setAccount({ ...account, paidUntil: event.target.value })} className={inputClass} /></label>
              <label className={labelClass}>Notes<textarea rows={4} maxLength={1000} value={account.note} onChange={(event) => setAccount({ ...account, note: event.target.value })} className={inputClass} /></label>
            </div>
            <button type="submit" disabled={saving} className={`mt-5 ${primaryButton}`}>Save payment details</button>
          </form>
        </div>

        <div className="grid gap-5">
          <section aria-labelledby="plan" className={cardClass}>
            <h2 id="plan" className="text-xl font-semibold">Plan</h2>
            <p className="mt-2 font-heading text-2xl font-bold">{PLANS[client.plan].name}</p>
            <p className={`text-sm ${mutedText}`}>₹{PLAN_OFFERS[client.plan].monthly.toLocaleString("en-IN")} a month on your website. {PLANS[client.plan].description}</p>
            {includesWhatsApp(client.plan) && <p className="mt-2 text-sm">The owner connects their WhatsApp number from their dashboard.</p>}
            <button type="button" disabled={saving} onClick={() => setChoosingPlan(true)} className={`mt-4 ${secondaryButton}`}>Change plan</button>
          </section>
          <section aria-labelledby="login" className={cardClass}>
            <h2 id="login" className="text-xl font-semibold">Owner&apos;s login</h2>
            <p className="mt-2 text-sm [overflow-wrap:anywhere]">{client.ownerEmail}</p>
            <p className={`text-sm ${mutedText}`}>{client.ownerHasSignedIn ? "Owner has signed in" : "Owner has not signed in yet"}</p>
            <button type="button" disabled={saving} onClick={() => void run(async () => { await sendJson(`${url}/access-link`, "POST"); return `Login link sent to ${client.ownerEmail}.`; })} className={`mt-4 ${secondaryButton}`}>Send login link</button>
          </section>
          <section aria-labelledby="bookings" className={cardClass}>
            <div className="flex items-start justify-between gap-3"><h2 id="bookings" className="text-xl font-semibold">Online bookings</h2><Badge variant={client.isActive ? "success" : "warning"}>{client.isActive ? "Active" : "Paused"}</Badge></div>
            <p className={`mt-2 text-sm ${mutedText}`}>{client.isActive ? "Customers can book." : "Customers can't book. Nothing is deleted."}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={`/book/${client.slug}`} target="_blank" className={secondaryButton}>Open booking page</Link>
              <button type="button" disabled={saving} onClick={() => setActive(!client.isActive)} className={client.isActive ? dangerButton : primaryButton}>{client.isActive ? "Pause bookings" : "Resume bookings"}</button>
            </div>
          </section>
        </div>
      </div>
      {choosingPlan && <BusinessPlan business={client} onSaved={(text) => { setChoosingPlan(false); void run(async () => text); }} onClose={() => setChoosingPlan(false)} />}
    </>
  );
}
