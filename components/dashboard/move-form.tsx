"use client";

import { type FormEvent, useState } from "react";
import { useOwnerRequest } from "@/components/dashboard/owner-request";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { StaffSelect } from "@/components/dashboard/staff-select";
import type { StaffMember } from "@/lib/booking/staff";
import { toLocal } from "@/lib/booking/availability";
import { fromTimeInput, localToInstant, toTimeInput } from "@/lib/calendar/dates";
import type { OwnerAppointment } from "@/lib/dashboard/appointments";

type Props = {
  businessId: string;
  timezone: string;
  appointment: OwnerAppointment;
  staff: StaffMember[];
  onMoved: (changes: { start_at: string; end_at: string; staff_id: string | null; staff_name: string | null }) => void;
  onClose: () => void;
};

export function MoveForm({ businessId, timezone, appointment, staff, onMoved, onClose }: Props) {
  const current = toLocal(appointment.start_at, timezone);
  const [date, setDate] = useState(current.date);
  const [time, setTime] = useState(toTimeInput(current.minutes));
  const [staffId, setStaffId] = useState(staff.some((member) => member.id === appointment.staff_id) ? appointment.staff_id! : staff[0]?.id ?? "");
  const { saving, save, refusal, reset, fail } = useOwnerRequest<{ appointment: { start_at: string; end_at: string; staff_id: string | null } }>(
    `/api/businesses/${businessId}/appointments/${appointment.id}`, "PATCH", ({ appointment: { start_at, end_at, staff_id } }) =>
      onMoved({ start_at, end_at, staff_id, staff_name: staff.find((member) => member.id === staff_id)?.name ?? appointment.staff_name }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const start = localToInstant(date, fromTimeInput(time), timezone);
    if (start === null) return fail("That time does not exist on this date");
    const length = Date.parse(appointment.end_at) - Date.parse(appointment.start_at);
    const newPerson = staffId && staffId !== appointment.staff_id ? { staff_id: staffId } : null;
    const newTime = start !== Date.parse(appointment.start_at) || !newPerson ? { start_at: new Date(start).toISOString(), end_at: new Date(start + length).toISOString() } : null;
    void save({ ...newPerson, ...newTime });
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-3 rounded-2xl bg-[#f3f6f1] p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>New date<input type="date" required value={date} onChange={(event) => { setDate(event.target.value); reset(); }} className={inputClass} /></label>
        <label className={labelClass}>New time<input type="time" required value={time} onChange={(event) => { setTime(event.target.value); reset(); }} className={inputClass} /></label>
      </div>
      {staff.length > 0 && <StaffSelect staff={staff} value={staffId} onChange={(value) => { setStaffId(value); reset(); }} />}
      {refusal}
      <div className="flex gap-2"><button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save time"}</button><button type="button" onClick={onClose} className={secondaryButton}>Close</button></div>
    </form>
  );
}
