"use client";

import { useEffect, useState } from "react";
import { todayIn } from "@/lib/booking/availability";
import { describeCategory } from "@/lib/booking/business-type";

import type { StaffMember } from "@/lib/booking/staff";

type Service = { id: string; name: string; description: string | null; duration_minutes: number; price: number };
type Props = { business: { id: string; name: string; slug: string; category: string | null; timezone: string }; services: Service[]; staff: StaffMember[]; staffWord: string };
type Slot = { value: string; label: string };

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

  return <main className="min-h-screen bg-[#f7f8f5] px-6 py-12 text-[#18221d]"><div className="mx-auto max-w-3xl"><div className="mb-8 rounded-3xl bg-[#17221d] p-8 text-white"><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#b9d5b4]">Book an appointment</p><h1 className="mt-3 text-4xl font-semibold tracking-[-1.5px]">{business.name}</h1><p className="mt-2 text-sm text-[#c2d0c4]">{describeCategory(business.category)} · {business.timezone}</p></div><section className="rounded-3xl border border-[#e2e9df] bg-white p-6"><div className="grid gap-5 md:grid-cols-2"><label className="grid gap-2 text-xs font-bold text-[#536358]">Choose service<select value={serviceId} onChange={(event) => setServiceId(event.target.value)} className="rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-sm">{services.length === 0 ? <option value="">Default appointment</option> : services.map((service) => <option key={service.id} value={service.id}>{service.name}{Number(service.price) > 0 ? ` · ₹${Number(service.price).toLocaleString("en-IN")}` : ""}</option>)}</select></label>{staff.length > 0 && <label className="grid gap-2 text-xs font-bold text-[#536358]">Choose {staffWord}<select value={staffId} onChange={(event) => setStaffId(event.target.value)} className="rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-sm"><option value="">Anyone available</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}{member.role ? ` · ${member.role}` : ""}</option>)}</select></label>}<label className="grid gap-2 text-xs font-bold text-[#536358]">Choose date<input type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} className="rounded-xl border border-[#dfe7db] bg-[#fbfcfa] px-4 py-3 text-sm" /></label></div><div className="mt-8 border-t border-[#edf0eb] pt-6"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Available times</h2>{loading && <span className="text-xs text-[#8a978d]">Loading...</span>}</div>{error && <p className="mt-4 rounded-xl bg-[#fff0f0] px-4 py-3 text-sm text-[#a53d3d]">{error}</p>}{success && <p className="mt-4 rounded-xl bg-[#edf6e9] px-4 py-3 text-sm text-[#36543d]">{success}{managePath && <> <a href={managePath} className="font-semibold underline">Cancel or reschedule it</a></>}</p>}{success && updatesUrl && <div className="mt-3 rounded-xl border border-[#cfe1c9] px-4 py-4 text-sm"><p>Want your confirmation and a reminder on WhatsApp? Open the chat and tap Send.</p><a href={updatesUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block rounded-full bg-[#1f6b3a] px-5 py-3 font-semibold text-white">Get updates on WhatsApp</a></div>}{!loading && !error && slots.length === 0 && <p className="mt-6 rounded-2xl border border-dashed border-[#ccd9c8] px-5 py-10 text-center text-sm text-[#8a978d]">{closedMessage || "No available slots for this date. Try another day."}</p>}{slots.length > 0 && <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">{slots.map((slot) => <button type="button" key={slot.value} onClick={() => setSelectedSlot(slot)} className={`rounded-xl border px-4 py-3 text-sm font-semibold ${selectedSlot?.value === slot.value ? "border-[#36543d] bg-[#36543d] text-white" : "border-[#dce5d8] text-[#36543d] hover:border-[#7ca47b] hover:bg-[#edf6e9]"}`}>{slot.label}</button>)}</div>}</div>{selectedSlot && <form onSubmit={bookAppointment} className="mt-8 grid gap-4 border-t border-[#edf0eb] pt-6"><h2 className="text-xl font-semibold">Your details · {selectedSlot.label}</h2><input required placeholder="Full name" value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} className="rounded-xl border border-[#dfe7db] px-4 py-3 text-sm" /><input required placeholder="Phone number" value={form.customerPhone} onChange={(event) => setForm({ ...form, customerPhone: event.target.value })} className="rounded-xl border border-[#dfe7db] px-4 py-3 text-sm" /><input type="email" placeholder="Email (optional)" value={form.customerEmail} onChange={(event) => setForm({ ...form, customerEmail: event.target.value })} className="rounded-xl border border-[#dfe7db] px-4 py-3 text-sm" /><button disabled={saving} className="rounded-full bg-[#17221d] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Booking..." : "Confirm appointment ↗"}</button><p className="legal-note">We share these details with {business.name} to manage your appointment. See our <a href="/privacy">privacy policy</a> and <a href="/terms">terms</a>.</p></form>}</section></div></main>;
}
