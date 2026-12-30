"use client";

import { useEffect, useRef, useState } from "react";
import { Shimmer } from "@/components/dashboard/skeleton";
import { cardClass, inputClass, labelClass, primaryButton } from "@/components/dashboard/ui";
import { buttonVariants } from "@/components/ui/button";
import { toLocal, todayIn } from "@/lib/booking/availability";
import { describeCategory } from "@/lib/booking/business-type";

import { addDays, formatDay } from "@/lib/calendar/dates";
import type { StaffMember } from "@/lib/booking/staff";

type Service = { id: string; name: string; description: string | null; duration_minutes: number; price: number };
type Props = { business: { id: string; name: string; slug: string; category: string | null; timezone: string }; services: Service[]; staff: StaffMember[]; staffWord: string };
type Slot = { value: string; label: string };

const PARTS_OF_DAY = [
  { name: "Morning", from: 0, to: 12 * 60 },
  { name: "Afternoon", from: 12 * 60, to: 17 * 60 },
  { name: "Evening", from: 17 * 60, to: 24 * 60 },
];

export default function BookingAvailabilityClient({ business, services, staff, staffWord }: Props) {
  const today = todayIn(business.timezone || "UTC");
  const [date, setDate] = useState(today);
  const [serviceId, setServiceId] = useState(services[0]?.id ?? "");
  const [staffId, setStaffId] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [closedMessage, setClosedMessage] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [updatesUrl, setUpdatesUrl] = useState<string | null>(null);
  const [form, setForm] = useState({ customerName: "", customerPhone: "", customerEmail: "" });
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState("");
  const [managePath, setManagePath] = useState("");
  const [error, setError] = useState("");

  const availabilityUrl = `/api/public/availability?${new URLSearchParams({ slug: business.slug, date, ...(serviceId ? { serviceId } : {}), ...(staffId ? { staffId } : {}) })}`;

  useEffect(() => {
    async function loadSlots() {
      setLoading(true); setError(""); setSuccess(""); setSelectedSlot(null);
      try {
        const response = await fetch(availabilityUrl);
        const result = await response.json();
        if (!response.ok) { setError(result.error ?? "Unable to load availability"); setSlots([]); return; }
        setSlots(result.slots ?? []);
        setClosedMessage(result.closed ? `Closed on this date${result.closed.reason ? `: ${result.closed.reason}` : ""}. Try another day.` : "");
      } catch { setError("Unable to load available slots."); setSlots([]); } finally { setLoading(false); }
    }
    loadSlots();
  }, [availabilityUrl]);

  async function bookAppointment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedSlot) return;
    setSaving(true); setError(""); setSuccess(""); setUpdatesUrl(null);
    const bookedSlot = selectedSlot;
    const duration = services.find((service) => service.id === serviceId)?.duration_minutes ?? 30;
    const start = new Date(bookedSlot.value);
    const end = new Date(start.getTime() + duration * 60000);
    try {
      const response = await fetch("/api/public/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: business.slug, serviceId, staffId, ...form, startAt: start.toISOString(), endAt: end.toISOString() }),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Unable to book appointment"); return; }
      // With several people, someone else may still be free at this time, so ask again.
      const updated = staff.length ? await fetch(availabilityUrl).then((answer) => (answer.ok ? answer.json() : null)).catch(() => null) : null;
      setSlots((currentSlots) => updated?.slots ?? currentSlots.filter((slot) => slot.value !== bookedSlot.value));
      setSuccess(`Appointment booked successfully${result.staffName ? ` with ${result.staffName}` : ""}!`);
      setManagePath(result.managePath ?? "");
      setUpdatesUrl(result.updatesUrl ?? null);
      setSelectedSlot(null);
      setForm({ customerName: "", customerPhone: "", customerEmail: "" });
    } catch { setError("Unable to book appointment. Please try again."); } finally { setSaving(false); }
  }

  const days = Array.from({ length: 14 }, (_, index) => addDays(today, index));
  const times = PARTS_OF_DAY
    .map(({ name, from, to }) => ({ name, slots: slots.filter((slot) => { const { minutes } = toLocal(slot.value, business.timezone || "UTC"); return minutes >= from && minutes < to; }) }))
    .filter((part) => part.slots.length);

  function choose(slot: Slot) {
    setSelectedSlot(slot);
    // On a phone the form is below the times, out of sight.
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: "nearest" }));
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
      <header className="px-1">
        <h1 className="text-4xl leading-none font-bold tracking-[-0.02em] sm:text-5xl">{business.name}</h1>
        <p className="mt-3 text-muted-foreground">{describeCategory(business.category)}. {staff.length === 1 ? `Appointments are with ${staff[0].name}. ` : ""}Choose a time and you are booked, no account needed.</p>
      </header>

      <section className={`${cardClass} mt-7`}>
        {success && (
          <div className="mb-6 rounded-lg bg-accent p-4 text-accent-foreground">
            <p>{success}{managePath && <> <a href={managePath} className="font-semibold underline underline-offset-3">Cancel or reschedule it</a></>}</p>
            {updatesUrl && <><p className="mt-3 text-sm">Want your confirmation and a reminder on WhatsApp? Open the chat and tap Send.</p><a href={updatesUrl} target="_blank" rel="noopener noreferrer" className={`mt-3 ${primaryButton}`}>Get updates on WhatsApp</a></>}
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <label className={labelClass}>Choose service<select value={serviceId} onChange={(event) => setServiceId(event.target.value)} className={inputClass}>{services.length === 0 ? <option value="">Default appointment</option> : services.map((service) => <option key={service.id} value={service.id}>{service.name}{Number(service.price) > 0 ? ` · ₹${Number(service.price).toLocaleString("en-IN")}` : ""}</option>)}</select></label>
          {staff.length > 1 && <label className={labelClass}>Choose {staffWord}<select value={staffId} onChange={(event) => setStaffId(event.target.value)} className={inputClass}><option value="">Anyone available</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}{member.role ? ` · ${member.role}` : ""}</option>)}</select></label>}
          <label className={labelClass}>Choose date<input type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} /></label>
        </div>
        <div role="group" aria-label="Next two weeks" className="-mx-5 mt-4 flex gap-2 overflow-x-auto px-5 py-1 sm:-mx-6 sm:px-6">
          {days.map((day) => (
            <button key={day} type="button" aria-pressed={day === date} aria-label={formatDay(day, { weekday: "long", day: "numeric", month: "long" })} onClick={() => setDate(day)} className={`grid w-14 shrink-0 justify-items-center rounded-lg border py-2 text-xs transition-colors ${day === date ? "border-primary bg-primary text-white" : "border-border hover:border-primary"}`}>
              <span>{formatDay(day, { weekday: "short" })}</span><span className="font-heading text-2xl leading-tight font-semibold">{Number(day.slice(8))}</span><span>{formatDay(day, { month: "short" })}</span>
            </button>
          ))}
        </div>

        <div className="mt-7 border-t border-border pt-6">
          <h2 className="text-2xl font-semibold">Available times</h2>
          <p className="text-sm text-muted-foreground">Times are in {business.timezone}.</p>
          {error && <p role="alert" className="mt-4 rounded-lg bg-destructive/8 px-4 py-3 text-sm text-destructive">{error}</p>}
          {loading && <div role="status" aria-label="Loading times" className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <Shimmer key={index} className="h-11" />)}</div>}
          {!loading && !error && slots.length === 0 && <p className="mt-5 rounded-lg bg-muted px-5 py-8 text-center text-sm">{closedMessage || "No available slots for this date. Try another day."}</p>}
          {!loading && times.map((part) => (
            <div key={part.name} className="mt-5">
              <h3 className="font-sans text-sm font-medium text-muted-foreground">{part.name}</h3>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {part.slots.map((slot) => <button type="button" key={slot.value} aria-pressed={selectedSlot?.value === slot.value} onClick={() => choose(slot)} className={`min-h-11 rounded-lg border text-sm font-semibold tabular-nums transition-colors ${selectedSlot?.value === slot.value ? "border-primary bg-primary text-white" : "border-input hover:border-primary hover:bg-accent"}`}>{slot.label}</button>)}
              </div>
            </div>
          ))}
        </div>

        {selectedSlot && (
          <form ref={formRef} onSubmit={bookAppointment} className="mt-7 grid scroll-mb-4 gap-4 border-t border-border pt-6">
            <h2 className="text-2xl font-semibold">Your details for {formatDay(date, { weekday: "short", day: "numeric", month: "short" })}, {selectedSlot.label}</h2>
            <label className={labelClass}>Your name<input required autoComplete="name" placeholder="Full name" value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} className={inputClass} /></label>
            <label className={labelClass}>Mobile<input required type="tel" autoComplete="tel" placeholder="Phone number" value={form.customerPhone} onChange={(event) => setForm({ ...form, customerPhone: event.target.value })} className={inputClass} /></label>
            <label className={labelClass}>Email<input type="email" autoComplete="email" placeholder="Email (optional)" value={form.customerEmail} onChange={(event) => setForm({ ...form, customerEmail: event.target.value })} className={inputClass} /></label>
            <button disabled={saving} className={buttonVariants({ size: "lg" })}>{saving ? "Booking..." : "Confirm appointment"}</button>
            <p className="legal-note">We share these details with {business.name} to manage your appointment. See our <a href="/privacy">privacy policy</a> and <a href="/terms">terms</a>.</p>
          </form>
        )}
      </section>
    </main>
  );
}
