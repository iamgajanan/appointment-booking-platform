"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { cardClass, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/ui";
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
  /** The business moved it and waits for a yes. */
  needsAnswer: boolean;
  initialBlock: ChangeBlock | null;
};

export default function ManageClient({ business, serviceId, staffId, serviceName: initialServiceName, noticeHours, initialAppointment, needsAnswer, initialBlock }: Props) {
  const { token } = useParams<{ token: string }>();
  const today = todayIn(business.timezone);
  const [appointment, setAppointment] = useState(initialAppointment);
  const [serviceName, setServiceName] = useState(initialServiceName);
  const [asking, setAsking] = useState(needsAnswer);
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

  async function submit(body: { action: "cancel" | "agree" } | { action: "reschedule"; startAt: string }) {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(`/api/public/manage/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Unable to change the appointment"); return; }
      setAppointment(result.appointment);
      setServiceName(result.serviceName);
      setMode("view");
      setAsking(false);
      if (body.action === "cancel") setBlock("cancelled");
      setMessage(body.action === "cancel" ? "Your appointment is cancelled." : body.action === "agree" ? "Thank you. See you then." : "Your appointment is moved to the new time.");
    } catch { setError("Unable to change the appointment. Please try again."); }
    finally { setSaving(false); }
  }

  const contact = business.phone
    ? <>call {business.name} on <a className="font-semibold underline" href={`tel:${business.phone.replace(/[^+\d]/g, "")}`}>{business.phone}</a></>
    : <>contact {business.name}</>;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
      <div>
        <header className="mb-7 px-1">
          <p className="text-muted-foreground">Your appointment at</p>
          <h1 className="mt-1 text-4xl leading-none font-bold tracking-[-0.02em] sm:text-5xl">{business.name}</h1>
        </header>

        <section className={cardClass}>
          <dl className="grid gap-4 text-sm">
            <div><dt className="text-sm text-muted-foreground">Service</dt><dd className="mt-0.5 text-lg font-semibold">{serviceName ?? "Appointment"}</dd></div>
            <div><dt className="text-sm text-muted-foreground">Date and time</dt><dd className="mt-0.5 text-lg font-semibold">{formatAppointmentTime(appointment.start_at, business.timezone)} ({business.timezone})</dd></div>
            <div><dt className="text-sm text-muted-foreground">Status</dt><dd className="mt-0.5 text-lg font-semibold capitalize">{appointment.status}</dd></div>
          </dl>

          {message && <p role="status" className="mt-6 rounded-lg bg-accent px-4 py-3 text-sm text-primary">{message}</p>}
          {error && <p role="alert" className="mt-6 rounded-lg bg-destructive/8 px-4 py-3 text-sm text-destructive">{error}</p>}

          {block === "cancelled" && <p className="mt-6 text-sm">Want another time? <a className="font-semibold underline" href={`/book/${business.slug}`}>Book a new appointment</a>.</p>}
          {block === "too-late" && <p className="mt-6 text-sm">Changes close {noticeHours} hour{noticeHours === 1 ? "" : "s"} before the appointment. To change it now, {contact}.</p>}
          {block === "started" && <p className="mt-6 text-sm">This appointment can no longer be changed online. If you need help, {contact}.</p>}

          {!block && asking && mode === "view" && <p className="mt-6 rounded-lg bg-warning px-4 py-3 text-sm text-warning-foreground">{business.name} had to move your appointment to this time. Does it suit you?</p>}

          {!block && mode === "view" && (
            <div className="mt-6 flex flex-wrap gap-3">
              {asking && <button type="button" disabled={saving} className={primaryButton} onClick={() => submit({ action: "agree" })}>Yes, keep this time</button>}
              <button type="button" className={asking ? secondaryButton : primaryButton} onClick={() => { setMode("reschedule"); setMessage(""); }}>Reschedule</button>
              <button type="button" className={secondaryButton} onClick={() => { setMode("cancel"); setMessage(""); }}>Cancel appointment</button>
            </div>
          )}

          {mode === "cancel" && (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="text-2xl font-semibold">Cancel this appointment?</h2>
              <p className="mt-2 text-sm">Your time will be offered to other customers.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" disabled={saving} className={primaryButton} onClick={() => submit({ action: "cancel" })}>{saving ? "Cancelling..." : "Yes, cancel it"}</button>
                <button type="button" disabled={saving} className={secondaryButton} onClick={() => { setMode("view"); setError(""); }}>Keep it</button>
              </div>
            </div>
          )}

          {mode === "reschedule" && (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="text-2xl font-semibold">Choose a new time</h2>
              <label className={`mt-4 ${labelClass}`}>New date<input type="date" min={today} value={date} onChange={(event) => event.target.value && setDate(event.target.value)} className={inputClass} /></label>
              {!slots && <p className="mt-4 text-sm">Loading times...</p>}
              {slots?.length === 0 && !error && <p className="mt-4 text-sm">{closedReason || "No available times on this date."} Try another day.</p>}
              {slots && slots.length > 0 && <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">{slots.map((item) => <button type="button" key={item.value} aria-pressed={slot?.value === item.value} onClick={() => setSlot(item)} className={`min-h-11 rounded-lg border text-sm font-semibold tabular-nums ${slot?.value === item.value ? "border-primary bg-primary text-white" : "border-border text-primary hover:bg-accent"}`}>{item.label}</button>)}</div>}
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
