"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { todayIn } from "@/lib/booking/availability";
import { formatAppointmentTime, type ChangeBlock } from "@/lib/booking/change-rules";

type Appointment = { start_at: string; status: string };
type Slot = { value: string; label: string };
type Props = {
  business: { name: string; slug: string; phone: string | null; timezone: string };
  serviceId: string | null;
  staffId: string | null;
  serviceName: string | null;
  noticeHours: number;
  initialAppointment: Appointment;
  initialBlock: ChangeBlock | null;
};

const primaryButton = "rounded-full bg-[#17221d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50";
const secondaryButton = "rounded-full border border-[#dce5d8] bg-white px-5 py-3 text-sm font-semibold text-[#17221d] disabled:opacity-50";

export default function ManageClient({ business, serviceId, staffId, serviceName: initialServiceName, noticeHours, initialAppointment, initialBlock }: Props) {
  const { token } = useParams<{ token: string }>();
  const today = todayIn(business.timezone);
  const [appointment, setAppointment] = useState(initialAppointment);
  const [serviceName, setServiceName] = useState(initialServiceName);
  const [block, setBlock] = useState(initialBlock);
  const [mode, setMode] = useState<"view" | "cancel" | "reschedule">("view");
  const [date, setDate] = useState(today);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [closedReason, setClosedReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (mode !== "reschedule") return;
    const controller = new AbortController();
    async function loadSlots() {
      setSlots(null); setSlot(null); setError(""); setClosedReason("");
      const query = new URLSearchParams({ slug: business.slug, date, ...(serviceId ? { serviceId } : {}), ...(staffId ? { staffId } : {}) });
      try {
        const response = await fetch(`/api/public/availability?${query}`, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok) { setError(result.error ?? "Unable to load available times"); setSlots([]); return; }
        setSlots(result.slots);
        if (result.closed) setClosedReason(`Closed on this date${result.closed.reason ? `: ${result.closed.reason}` : ""}.`);
      } catch {
        if (!controller.signal.aborted) { setError("Unable to load available times"); setSlots([]); }
      }
    }
    loadSlots();
    return () => controller.abort();
  }, [mode, date, business.slug, serviceId, staffId]);

  async function submit(body: { action: "cancel" } | { action: "reschedule"; startAt: string }) {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/public/manage/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Unable to change the appointment"); return; }
      setAppointment(result.appointment);
      setServiceName(result.serviceName);
      setMode("view");
      if (body.action === "cancel") setBlock("cancelled");
      setMessage(body.action === "cancel" ? "Your appointment is cancelled." : "Your appointment is moved to the new time.");
    } catch { setError("Unable to change the appointment. Please try again."); }
    finally { setSaving(false); }
  }

  const contact = business.phone
    ? <>call {business.name} on <a className="font-semibold underline" href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a></>
    : <>contact {business.name}</>;

  return (
    <main className="min-h-screen bg-[#f7f8f5] px-6 py-12 text-[#18221d]">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 rounded-3xl bg-[#17221d] p-8 text-white">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#b9d5b4]">Your appointment</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-1.5px]">{business.name}</h1>
        </div>

        <section className="rounded-3xl border border-[#e2e9df] bg-white p-6">
          <dl className="grid gap-4 text-sm">
            <div><dt className="text-xs font-bold text-[#536358]">Service</dt><dd className="mt-1">{serviceName ?? "Appointment"}</dd></div>
            <div><dt className="text-xs font-bold text-[#536358]">Date and time</dt><dd className="mt-1">{formatAppointmentTime(appointment.start_at, business.timezone)} ({business.timezone})</dd></div>
            <div><dt className="text-xs font-bold text-[#536358]">Status</dt><dd className="mt-1 capitalize">{appointment.status}</dd></div>
          </dl>

          {message && <p role="status" className="mt-6 rounded-xl bg-[#edf6e9] px-4 py-3 text-sm text-[#36543d]">{message}</p>}
          {error && <p role="alert" className="mt-6 rounded-xl bg-[#fff0f0] px-4 py-3 text-sm text-[#a53d3d]">{error}</p>}

          {block === "cancelled" && <p className="mt-6 text-sm">Want another time? <a className="font-semibold underline" href={`/book/${business.slug}`}>Book a new appointment</a>.</p>}
          {block === "too-late" && <p className="mt-6 text-sm">Changes close {noticeHours} hour{noticeHours === 1 ? "" : "s"} before the appointment. To change it now, {contact}.</p>}
          {block === "started" && <p className="mt-6 text-sm">This appointment can no longer be changed online. If you need help, {contact}.</p>}

          {!block && mode === "view" && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className={primaryButton} onClick={() => { setMode("reschedule"); setMessage(""); }}>Reschedule</button>
              <button type="button" className={secondaryButton} onClick={() => { setMode("cancel"); setMessage(""); }}>Cancel appointment</button>
            </div>
          )}

          {mode === "cancel" && (
            <div className="mt-6 border-t border-[#edf0eb] pt-6">
              <h2 className="text-xl font-semibold">Cancel this appointment?</h2>
              <p className="mt-2 text-sm">Your time will be offered to other customers.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" disabled={saving} className={primaryButton} onClick={() => submit({ action: "cancel" })}>{saving ? "Cancelling..." : "Yes, cancel it"}</button>
                <button type="button" disabled={saving} className={secondaryButton} onClick={() => { setMode("view"); setError(""); }}>Keep it</button>
              </div>
            </div>
          )}

          {mode === "reschedule" && (
            <div className="mt-6 border-t border-[#edf0eb] pt-6">
              <h2 className="text-xl font-semibold">Choose a new time</h2>
              <label className="mt-4 grid gap-2 text-xs font-bold text-[#536358]">New date<input type="date" min={today} value={date} onChange={(event) => event.target.value && setDate(event.target.value)} className="rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-sm" /></label>
              {!slots && <p className="mt-4 text-sm">Loading times...</p>}
              {slots?.length === 0 && !error && <p className="mt-4 text-sm">{closedReason || "No available times on this date."} Try another day.</p>}
              {slots && slots.length > 0 && <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{slots.map((item) => <button type="button" key={item.value} aria-pressed={slot?.value === item.value} onClick={() => setSlot(item)} className={`rounded-xl border px-4 py-3 text-sm font-semibold ${slot?.value === item.value ? "border-[#36543d] bg-[#36543d] text-white" : "border-[#dce5d8] text-[#36543d] hover:bg-[#edf6e9]"}`}>{item.label}</button>)}</div>}
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" disabled={!slot || saving} className={primaryButton} onClick={() => slot && submit({ action: "reschedule", startAt: slot.value })}>{saving ? "Moving..." : slot ? `Move to ${slot.label}` : "Choose a time"}</button>
                <button type="button" disabled={saving} className={secondaryButton} onClick={() => { setMode("view"); setError(""); }}>Keep current time</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
