"use client";

import { useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { MoveForm } from "@/components/dashboard/move-form";
import { dangerButton, failure, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson, StatusBadge } from "@/components/dashboard/ui";
import { describeVisit, type StaffMember } from "@/lib/booking/staff";
import type { OwnerAppointment } from "@/lib/dashboard/appointments";
import type { TimeBlock } from "@/lib/dashboard/calendar";
import { formatDateTime, formatTime } from "@/lib/format";
import type { Selected } from "./calendar-client";

type Shared = { businessId: string; timezone: string; staff: StaffMember[]; onChanged: (message: string) => void };
type Props = Shared & { now: number; selected: Selected; onClose: () => void };

export default function DetailsDialog({ selected, now, onClose, ...shared }: Props) {
  return "block" in selected
    ? <Modal title={selected.block.reason || "Blocked time"} onClose={onClose}><BlockDetails block={selected.block} {...shared} /></Modal>
    : <Modal title={selected.appointment.customer_name} onClose={onClose}><AppointmentDetails appointment={selected.appointment} now={now} {...shared} /></Modal>;
}

function useAction(onChanged: Shared["onChanged"]) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  async function run(action: () => Promise<unknown>, done: string) {
    setSaving(true);
    setNotice(null);
    try {
      await action();
      onChanged(done);
    } catch (error) {
      setNotice(failure(error));
      setSaving(false);
    }
  }
  return { saving, notice, run };
}

function BlockDetails({ block, businessId, timezone, staff, onChanged }: Shared & { block: TimeBlock }) {
  const { saving, notice, run } = useAction(onChanged);
  return (
    <>
      <p className="mb-5 text-sm">{formatDateTime(block.start_at, timezone)} – {formatTime(block.end_at, timezone)}{staff.length > 1 && ` · ${block.staff_id ? staff.find((member) => member.id === block.staff_id)?.name ?? "Hidden team member" : "Everyone"}`}</p>
      <Notice notice={notice} />
      <button type="button" disabled={saving} onClick={() => run(() => sendJson(`/api/businesses/${businessId}/blocks/${block.id}`, "DELETE"), "Time unblocked. Customers can book it again.")} className={primaryButton}>Unblock this time</button>
    </>
  );
}

function AppointmentDetails({ appointment, now, businessId, timezone, staff, onChanged }: Shared & { appointment: OwnerAppointment; now: number }) {
  const { saving, notice, run } = useAction(onChanged);
  const [step, setStep] = useState<"view" | "move" | "cancel">("view");
  const open = appointment.status !== "completed" && appointment.status !== "cancelled";
  const setStatus = (status: string, done: string) => run(() => sendJson(`/api/businesses/${businessId}/appointments/${appointment.id}`, "PATCH", { status }), done);

  return (
    <>
      <StatusBadge status={appointment.status} noShow={appointment.no_show} />
      <p className="mt-3 text-sm font-semibold">{formatDateTime(appointment.start_at, timezone)} – {formatTime(appointment.end_at, timezone)}</p>
      <p className={`mt-1 text-sm ${mutedText}`}>{describeVisit(appointment.service_name, appointment.staff_name)}</p>
      <p className="mb-5 mt-3 break-all text-sm">
        {appointment.customer_phone ? <a href={`tel:${appointment.customer_phone}`} className="font-medium text-primary underline underline-offset-3">{appointment.customer_phone}</a> : "No phone number"}
        {appointment.customer_email && <><br />{appointment.customer_email}</>}
      </p>
      {appointment.source === "whatsapp" && (
        <p className={`-mt-2 mb-5 rounded-2xl bg-accent px-4 py-3 text-sm ${mutedText}`}>
          Booked on WhatsApp. We can&apos;t tell them about changes you make here, so{" "}
          <a href={`https://wa.me/${appointment.customer_phone?.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-3">message them on WhatsApp</a>.
        </p>
      )}
      <Notice notice={notice} />
      {open && step === "view" && (
        <div className="flex flex-wrap gap-2">
          {Date.parse(appointment.start_at) <= now && <button type="button" disabled={saving} onClick={() => setStatus("completed", `${appointment.customer_name}'s appointment is completed.`)} className={primaryButton}>Mark completed</button>}
          <button type="button" disabled={saving} onClick={() => setStep("move")} className={secondaryButton}>Move</button>
          <button type="button" disabled={saving} onClick={() => setStep("cancel")} className={dangerButton}>Cancel appointment</button>
        </div>
      )}
      {step === "cancel" && (
        <div className="rounded-2xl bg-destructive/8 p-4">
          <p className="mb-3 text-sm">Cancel this appointment? The time becomes free for others.</p>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={() => setStatus("cancelled", `${appointment.customer_name}'s appointment is cancelled.`)} className={primaryButton}>Yes, cancel it</button><button type="button" onClick={() => setStep("view")} className={secondaryButton}>Keep it</button></div>
        </div>
      )}
      {step === "move" && <MoveForm businessId={businessId} timezone={timezone} appointment={appointment} staff={staff} onMoved={({ start_at, staff_name }) => onChanged(`${appointment.customer_name} is moved to ${formatDateTime(start_at, timezone)}${staff_name ? ` with ${staff_name}` : ""}.`)} onClose={() => setStep("view")} />}
    </>
  );
}
