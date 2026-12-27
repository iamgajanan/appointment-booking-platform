"use client";

import { type FormEvent, useState } from "react";
import { useOwnerRequest } from "@/components/dashboard/owner-request";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { toLocal } from "@/lib/booking/availability";
import { fromTimeInput, localToInstant, toTimeInput } from "@/lib/calendar/dates";
import type { OwnerAppointment } from "@/lib/dashboard/appointments";

type Props = {
  businessId: string;
  timezone: string;
  appointment: OwnerAppointment;
  onMoved: (changes: { start_at: string; end_at: string }) => void;
  onClose: () => void;
};

export function MoveForm({ businessId, timezone, appointment, onMoved, onClose }: Props) {
  const current = toLocal(appointment.start_at, timezone);
  const [date, setDate] = useState(current.date);
  const [time, setTime] = useState(toTimeInput(current.minutes));
  const { saving, save, refusal, reset, fail } = useOwnerRequest<{ appointment: { start_at: string; end_at: string } }>(
    `/api/businesses/${businessId}/appointments/${appointment.id}`, "PATCH", (result) => onMoved(result.appointment));

  function submit(event: FormEvent) {
    event.preventDefault();
    const start = localToInstant(date, fromTimeInput(time), timezone);
    if (start === null) return fail("That time does not exist on this date");
    const length = Date.parse(appointment.end_at) - Date.parse(appointment.start_at);
    void save({ start_at: new Date(start).toISOString(), end_at: new Date(start + length).toISOString() });
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-2xl bg-[#f3f6f1] p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>New date<input type="date" required value={date} onChange={(event) => { setDate(event.target.value); reset(); }} className={inputClass} /></label>
        <label className={labelClass}>New time<input type="time" required value={time} onChange={(event) => { setTime(event.target.value); reset(); }} className={inputClass} /></label>
      </div>
      {refusal}
      <div className="flex gap-2"><button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save time"}</button><button type="button" onClick={onClose} className={secondaryButton}>Close</button></div>
    </form>
  );
}
