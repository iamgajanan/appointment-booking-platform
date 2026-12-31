"use client";

import { type FormEvent, useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { formatDateTime } from "@/lib/format";
import { includesWhatsApp, type Plan, PLAN_KEYS, PLANS } from "@/lib/plans";
import type { Client } from "@/lib/admin/clients";

type BusinessProps = { business: Pick<Client, "id" | "name" | "plan" | "whatsAppInstance">; onSaved: (message: string) => void; onClose: () => void };

export function BusinessPlan({ business, onSaved, onClose }: BusinessProps) {
  const [plan, setPlan] = useState<Plan>(business.plan);
  const [instance, setInstance] = useState(business.whatsAppInstance?.startsWith("appointly-") ? "" : business.whatsAppInstance ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const losesWhatsApp = includesWhatsApp(business.plan) && !includesWhatsApp(plan);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/admin/businesses/${business.id}`, "PATCH", { plan, instance });
      onSaved(`${business.name} is on the ${PLANS[plan].name} plan.`);
    } catch (error) {
      setNotice(failure(error));
      setSaving(false);
    }
  }

  return (
    <Modal title={`Plan for ${business.name}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <fieldset className="grid gap-3">
          <legend className="sr-only">Plan</legend>
          {PLAN_KEYS.map((key) => (
            <label key={key} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${plan === key ? "border-primary bg-muted" : "border-border"}`}>
              <input type="radio" name="plan" aria-label={PLANS[key].name} checked={plan === key} onChange={() => setPlan(key)} className="mt-1 h-4 w-4 accent-primary" />
              <span><span className="block text-sm font-semibold">{PLANS[key].name}</span><span className={`block text-sm ${mutedText}`}>{PLANS[key].description}</span></span>
            </label>
          ))}
        </fieldset>
        {losesWhatsApp && <p className="rounded-2xl bg-warning px-4 py-3 text-sm text-warning-foreground">This disconnects their WhatsApp number. They must connect it again if you change the plan back.</p>}
        {includesWhatsApp(plan) && (
          <details className="text-sm">
            <summary className="cursor-pointer py-2 font-semibold">Use a number I set up in Evolution</summary>
            <label className={`mt-2 ${labelClass}`}>Existing Evolution instance (optional)<input maxLength={100} autoCapitalize="none" autoComplete="off" value={instance} onChange={(event) => setInstance(event.target.value)} className={inputClass} /></label>
            <p className={`mt-2 ${mutedText}`}>Usually empty: the owner connects their own number from their dashboard.</p>
          </details>
        )}
        <Notice notice={notice} />
        <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
      </form>
    </Modal>
  );
}

export function BotKey({ status }: { status: { createdAt: string; lastUsedAt: string | null } | null }) {
  const [key, setKey] = useState("");
  const [created, setCreated] = useState(status !== null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function create() {
    if (created && !window.confirm("Create a new key? The current one stops working at once, and WhatsApp booking stops until you put the new key in n8n.")) return;
    setSaving(true);
    setNotice(null);
    try {
      setKey((await sendJson("/api/admin/bot-key", "POST")).key);
      setCreated(true);
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Bearer ${key}`);
      setNotice({ text: "Copied. Paste it as the value of the Header Auth credential in n8n.", failed: false });
    } catch {
      setNotice({ text: "Couldn't copy. Press and hold the key to select it.", failed: true });
    }
  }

  return (
    <section aria-labelledby="bot-key" className="rounded-xl border border-border bg-card p-6">
      <h2 id="bot-key" className="text-xl font-semibold">WhatsApp assistant key</h2>
      <p className={`mt-2 text-sm ${mutedText}`}>
        n8n uses this key to reach Appointly.{" "}
        {!key && status && (status.lastUsedAt ? `Last used ${formatDateTime(status.lastUsedAt, "Asia/Kolkata")}.` : "It has not been used yet.")}
      </p>
      {key && (
        <div className="mt-4">
          <p className="text-sm font-semibold">Copy it now. It won&apos;t be shown again.</p>
          <code className="mt-2 block break-all rounded-xl bg-muted px-4 py-3 text-sm">Bearer {key}</code>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {key && <button type="button" onClick={copy} className={primaryButton}>Copy</button>}
        {!key && <button type="button" disabled={saving} onClick={create} className={created ? secondaryButton : primaryButton}>{saving ? "Creating…" : created ? "Replace key" : "Create key"}</button>}
      </div>
      <div className="mt-4"><Notice notice={notice} /></div>
    </section>
  );
}
