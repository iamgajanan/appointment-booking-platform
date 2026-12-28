"use client";

import { type FormEvent, useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { formatDateTime } from "@/lib/format";
import type { AdminBusiness } from "./admin-client";

type BusinessProps = { business: AdminBusiness; onSaved: (message: string) => void; onClose: () => void };

export function BusinessWhatsApp({ business, onSaved, onClose }: BusinessProps) {
  const [enabled, setEnabled] = useState(business.whatsAppEnabled);
  const [instance, setInstance] = useState(business.whatsAppInstance?.startsWith("appointly-") ? "" : business.whatsAppInstance ?? "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/admin/businesses/${business.id}`, "PATCH", { whatsApp: { enabled, instance } });
      onSaved(enabled ? `WhatsApp booking is on for ${business.name}.` : `WhatsApp booking is off for ${business.name}.`);
    } catch (error) {
      setNotice(failure(error));
      setSaving(false);
    }
  }

  return (
    <Modal title={`WhatsApp for ${business.name}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-4">
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-[#e2e9df] p-4 text-sm font-semibold">
          Customers can book on WhatsApp
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="h-5 w-5 accent-[#315c39]" />
        </label>
        <label className={labelClass}>Existing Evolution instance (optional)<input maxLength={100} autoCapitalize="none" autoComplete="off" value={instance} onChange={(event) => setInstance(event.target.value)} className={inputClass} /></label>
        <p className={`text-sm ${mutedText}`}>Leave this empty: the owner connects their own number from the WhatsApp page in their dashboard. Fill it in only for a number you set up in Evolution yourself. Turning WhatsApp off disconnects a number the owner connected.</p>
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
    <section aria-labelledby="bot-key" className="mt-10 rounded-3xl border border-[#e2e9df] bg-white p-6">
      <h2 id="bot-key" className="text-xl font-semibold">WhatsApp assistant key</h2>
      <p className={`mt-2 text-sm ${mutedText}`}>
        n8n uses this key to reach Appointly.{" "}
        {!key && status && (status.lastUsedAt ? `Last used ${formatDateTime(status.lastUsedAt, "Asia/Kolkata")}.` : "It has not been used yet.")}
      </p>
      {key && (
        <div className="mt-4">
          <p className="text-sm font-semibold">Copy it now. It won&apos;t be shown again.</p>
          <code className="mt-2 block break-all rounded-xl bg-[#f3f6f1] px-4 py-3 text-sm">Bearer {key}</code>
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
