"use client";

import { type FormEvent, useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { useOwnerRequest } from "@/components/dashboard/owner-request";
import { inputClass, labelClass, mutedText, primaryButton } from "@/components/dashboard/ui";
import { StaffSelect } from "@/components/dashboard/staff-select";
import type { StaffMember } from "@/lib/booking/staff";
import { fromTimeInput, localToInstant, toTimeInput } from "@/lib/calendar/dates";
import { formatDateTime } from "@/lib/format";
import type { Service } from "./calendar-client";

/** `person`: whose calendar is open, if anyone's. */
type FormProps = { staff: StaffMember[]; person: string; businessId: string; timezone: string; start: { date: string; minutes: number }; onSaved: (message: string) => void };
type Props = FormProps & { services: Service[]; onClose: () => void };

export default function EntryDialog({ services, onClose, ...form }: Props) {
  const [kind, setKind] = useState<"booking" | "block">("booking");
  return (
    <Modal title={kind === "booking" ? "Add booking" : "Block time"} onClose={onClose}>
      <div role="group" aria-label="What to add" className="mb-5 grid grid-cols-2 rounded-full bg-[#eef2ec] p-1 text-sm font-semibold">
        {([["booking", "Booking"], ["block", "Block time"]] as const).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`rounded-full py-2.5 transition-colors ${kind === value ? "bg-white shadow-sm" : "text-[#4a5a4f]"}`}>{label}</button>
        ))}
      </div>
      {kind === "booking" ? <BookingForm services={services} {...form} /> : <BlockForm {...form} />}
    </Modal>
  );
}

function describeSent(channels: (string | false)[]) {
  const sent = channels.filter(Boolean);
  return sent.length ? ` Confirmation sent by ${new Intl.ListFormat("en").format(sent as string[])}.` : "";
}

function BookingForm({ businessId, timezone, start, services, staff, person, onSaved }: FormProps & { services: Service[] }) {
  const [form, setForm] = useState({ serviceId: services[0]?.id ?? "", staffId: person || (staff[0]?.id ?? ""), date: start.date, time: toTimeInput(start.minutes), customerName: "", customerPhone: "", customerEmail: "" });
  const { saving, save, refusal, reset, fail } = useOwnerRequest<{ appointment: { start_at: string }; emailSent: boolean; smsSent: boolean; whatsAppSent: boolean }>(`/api/businesses/${businessId}/appointments`, "POST", ({ appointment, emailSent, smsSent, whatsAppSent }) =>
    onSaved(`${form.customerName.trim()} is booked for ${formatDateTime(appointment.start_at, timezone)}.${describeSent([emailSent && "email", smsSent && "SMS", whatsAppSent && "WhatsApp"])}`));

  function set(field: keyof typeof form, value: string) {
    setForm({ ...form, [field]: value });
    reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const instant = localToInstant(form.date, fromTimeInput(form.time), timezone);
    if (instant === null) return fail("That time does not exist on this date");
    void save({ ...form, startAt: new Date(instant).toISOString() });
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <label className={labelClass}>Customer name<input required maxLength={120} autoComplete="off" value={form.customerName} onChange={(event) => set("customerName", event.target.value)} className={inputClass} /></label>
      <label className={labelClass}>Phone (optional)<input type="tel" maxLength={32} autoComplete="off" value={form.customerPhone} onChange={(event) => set("customerPhone", event.target.value)} className={inputClass} /></label>
      <label className={labelClass}>Email (optional, for confirmation and reminder)<input type="email" maxLength={254} autoComplete="off" value={form.customerEmail} onChange={(event) => set("customerEmail", event.target.value)} className={inputClass} /></label>
      {services.length > 0 && <label className={labelClass}>Service<select value={form.serviceId} onChange={(event) => set("serviceId", event.target.value)} className={inputClass}>{services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.duration_minutes} min</option>)}</select></label>}
      {staff.length > 0 && <StaffSelect staff={staff} value={form.staffId} onChange={(value) => set("staffId", value)} />}
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>Date<input type="date" required value={form.date} onChange={(event) => set("date", event.target.value)} className={inputClass} /></label>
        <label className={labelClass}>Time<input type="time" required value={form.time} onChange={(event) => set("time", event.target.value)} className={inputClass} /></label>
      </div>
      {refusal}
      <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save booking"}</button>
    </form>
  );
}

function BlockForm({ businessId, timezone, start, staff, person, onSaved }: FormProps) {
  const [form, setForm] = useState({ date: start.date, from: toTimeInput(start.minutes), to: toTimeInput(Math.min(24 * 60 - 1, start.minutes + 60)), reason: "", staffId: person });
  const { saving, save, refusal, reset, fail } = useOwnerRequest<{ existingBookings: number }>(`/api/businesses/${businessId}/blocks`, "POST", ({ existingBookings: count }) =>
    onSaved(count ? `Time blocked. ${count} existing ${count === 1 ? "booking overlaps and is" : "bookings overlap and are"} not cancelled.` : "Time blocked. Customers can't book it."));

  function set(field: keyof typeof form, value: string) {
    setForm({ ...form, [field]: value });
    reset();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const from = localToInstant(form.date, fromTimeInput(form.from), timezone);
    const to = localToInstant(form.date, fromTimeInput(form.to), timezone);
    if (from === null || to === null) return fail("That time does not exist on this date");
    void save({ startAt: new Date(from).toISOString(), endAt: new Date(to).toISOString(), reason: form.reason, staffId: form.staffId });
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className={`text-sm ${mutedText}`}>Customers can&apos;t book this time. For whole days, add a holiday in Hours and holidays.</p>
      {staff.length > 0 && <StaffSelect label="Whose time" everyone staff={staff} value={form.staffId} onChange={(value) => set("staffId", value)} />}
      <label className={labelClass}>Date<input type="date" required value={form.date} onChange={(event) => set("date", event.target.value)} className={inputClass} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>From<input type="time" required value={form.from} onChange={(event) => set("from", event.target.value)} className={inputClass} /></label>
        <label className={labelClass}>To<input type="time" required value={form.to} onChange={(event) => set("to", event.target.value)} className={inputClass} /></label>
      </div>
      <label className={labelClass}>Reason (optional, only you see it)<input maxLength={120} value={form.reason} onChange={(event) => set("reason", event.target.value)} placeholder="Team meeting" className={inputClass} /></label>
      {refusal}
      <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Block this time"}</button>
    </form>
  );
}
