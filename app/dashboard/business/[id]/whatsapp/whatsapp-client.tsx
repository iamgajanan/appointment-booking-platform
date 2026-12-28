"use client";

import Image from "next/image";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Shimmer } from "@/components/dashboard/skeleton";
import { cardClass, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import type { WhatsAppStatus } from "@/lib/whatsapp/evolution";

const POLL_MS = 4_000;
/** WhatsApp drops the connection for a few seconds right after a scan, so one "disconnected" is not the end. */
const MAX_DROPS = 5;

export default function WhatsAppClient({ businessId, businessName, aiOn }: { businessId: string; businessName: string; aiOn: boolean }) {
  const url = `/api/businesses/${businessId}/whatsapp`;
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [method, setMethod] = useState<"qr" | "code">("qr");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [started, setStarted] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  const drops = useRef(0);
  const refresh = useCallback(async () => {
    try {
      const next: WhatsAppStatus = await sendJson(url, "GET");
      drops.current = next.state === "disconnected" ? drops.current + 1 : 0;
      setStatus((current) => (current?.state === "connecting" && next.state === "disconnected" && drops.current < MAX_DROPS ? current : next));
    } catch (error) {
      setNotice(failure(error));
    }
  }, [url]);

  // Checks once when the page opens, then keeps checking while a number is being linked. Codes change every minute or so.
  const connecting = status?.state === "connecting";
  useEffect(() => {
    const first = connecting ? undefined : setTimeout(refresh, 0);
    const timer = connecting && !saving ? setInterval(refresh, POLL_MS) : undefined;
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [connecting, refresh, saving]);

  async function run(action: () => Promise<WhatsAppStatus>, done?: string) {
    setSaving(true);
    setNotice(null);
    drops.current = 0;
    try {
      setStatus(await action());
      if (done) setNotice({ text: done, failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  function connect(event: FormEvent) {
    event.preventDefault();
    setStarted(true);
    void run(() => sendJson(url, "POST", method === "code" ? { phone } : {}));
  }

  function disconnect() {
    if (!window.confirm("Disconnect this number? WhatsApp messages stop at once. Appointments already booked stay.")) return;
    setStarted(false);
    void run(() => sendJson(url, "DELETE"), "Number disconnected.");
  }

  if (!status) {
    return notice
      ? <><Notice notice={notice} /><button type="button" onClick={() => { setNotice(null); void refresh(); }} className={primaryButton}>Try again</button></>
      : <div role="status" aria-label="Loading"><Shimmer className="h-64 w-full !rounded-3xl" /></div>;
  }

  if (status.state === "connected") {
    return (
      <>
        <Notice notice={notice} />
        <section className={cardClass}>
          <span className="rounded-full bg-[#e8f1e4] px-3 py-1 text-xs font-bold text-[#315c39]">Connected</span>
          <h2 className="mt-4 text-2xl font-semibold">{status.number ?? "Your number"}</h2>
          <p className={`mt-2 text-sm ${mutedText}`}>{aiOn ? `The assistant replies to messages here as ${businessName}. Bookings appear in your calendar with the customer's reason.` : "Confirmations and reminders go out from this number. You answer messages yourself."}</p>
          <p className={`mt-2 text-sm ${mutedText}`}>Keep WhatsApp installed on that phone, and open it at least once every two weeks to stay connected.</p>
          <button type="button" disabled={saving} onClick={disconnect} className={`mt-5 ${secondaryButton} !text-[#9b3232]`}>{saving ? "Disconnecting…" : "Disconnect"}</button>
        </section>
      </>
    );
  }

  return (
    <>
      <Notice notice={notice ?? (started && !saving && status.state === "disconnected" ? { text: "The code ran out before the number was linked. Start again when you are ready.", failed: true } : null)} />
      {status.state === "connecting" ? <LinkSteps status={status} saving={saving} onCancel={() => { setStarted(false); void run(() => sendJson(url, "DELETE")); }} /> : (
        <form onSubmit={connect} className={cardClass}>
          <h2 className="text-lg font-semibold">Connect your number</h2>
          <p className="mt-3 rounded-2xl bg-[#fff6e0] px-4 py-3 text-sm text-[#6f4b0c]"><strong>Use a number only for this business.</strong> {aiOn ? "The assistant replies to everyone who messages it, including friends and family." : "Customers will get their messages from it."}</p>
          <fieldset className="mt-5 grid gap-3">
            <legend className="mb-2 text-sm font-semibold">Where is that WhatsApp?</legend>
            {([["qr", "On another phone", "Scan a QR code shown on this screen."], ["code", "On this phone", "Type a short code into WhatsApp."]] as const).map(([value, title, description]) => (
              <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${method === value ? "border-[#5d8a60] bg-[#f3f8f0]" : "border-[#e2e9df]"}`}>
                <input type="radio" name="method" checked={method === value} onChange={() => setMethod(value)} className="mt-1 h-4 w-4 accent-[#315c39]" />
                <span><span className="block text-sm font-semibold">{title}</span><span className={`block text-sm ${mutedText}`}>{description}</span></span>
              </label>
            ))}
          </fieldset>
          {method === "code" && <label className={`mt-4 ${labelClass}`}>WhatsApp number with country code<input type="tel" required maxLength={24} placeholder="+91 98765 43210" value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass} /></label>}
          <button type="submit" disabled={saving} className={`mt-5 ${primaryButton}`}>{saving ? "Getting your code…" : "Connect WhatsApp"}</button>
        </form>
      )}
    </>
  );
}

function LinkSteps({ status, saving, onCancel }: { status: Extract<WhatsAppStatus, { state: "connecting" }>; saving: boolean; onCancel: () => void }) {
  const code = status.pairingCode;
  return (
    <section className={cardClass}>
      <h2 className="text-lg font-semibold">{code ? "Type this code into WhatsApp" : "Scan this code with WhatsApp"}</h2>
      <div className="mt-5 grid items-start gap-6 md:grid-cols-[auto_1fr]">
        {code
          ? <p className="rounded-2xl bg-[#f3f6f1] px-6 py-5 text-center font-mono text-3xl font-bold tracking-[4px]">{code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code}</p>
          : status.qr
            ? <Image src={status.qr} alt="WhatsApp QR code" width={260} height={260} unoptimized className="mx-auto rounded-2xl border border-[#e2e9df]" />
            : <div role="status" aria-label="Getting a code"><Shimmer className="mx-auto h-[260px] w-[260px]" /></div>}
        <ol className="grid list-decimal gap-2 pl-5 text-sm">
          <li>Open WhatsApp, then <strong>Settings</strong>, or the <strong>⋮</strong> menu on Android.</li>
          <li>Tap <strong>Linked devices</strong>, then <strong>Link a device</strong>.</li>
          <li>{code ? <>Tap <strong>Link with phone number instead</strong> and type the code.</> : "Point the phone at this code."}</li>
          <li>Wait here. This page updates by itself.</li>
        </ol>
      </div>
      <button type="button" disabled={saving} onClick={onCancel} className={`mt-6 ${secondaryButton}`}>Cancel</button>
    </section>
  );
}
