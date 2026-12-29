"use client";

import { useMemo, useState } from "react";
import { MoveForm } from "@/components/dashboard/move-form";
import { cardClass, EmptyState, failure, inputClass, mutedText, Notice, type NoticeState, PageHeader, sendJson, StatusBadge } from "@/components/dashboard/ui";
import { describeVisit, type StaffMember } from "@/lib/booking/staff";
import type { OwnerAppointment } from "@/lib/dashboard/appointments";
import { formatDateTime, formatTime } from "@/lib/format";

const FILTERS = { upcoming: "Upcoming", past: "Past, not closed", completed: "Completed", cancelled: "Cancelled", all: "All" };
type Filter = keyof typeof FILTERS;
type Props = { business: { id: string; timezone: string }; staff: StaffMember[]; initialAppointments: OwnerAppointment[]; initialFilter: Filter; now: number };

const smallButton = "rounded-full border border-[#d5dfd0] bg-white px-4 py-2.5 text-xs font-semibold text-[#17221d] hover:bg-[#f3f8f0] disabled:opacity-50";

function matches(appointment: OwnerAppointment, filter: Filter, now: number) {
  const open = appointment.status !== "cancelled" && appointment.status !== "completed";
  if (filter === "all") return true;
  if (filter === "upcoming") return open && Date.parse(appointment.end_at) > now;
  if (filter === "past") return open && Date.parse(appointment.end_at) <= now;
  return appointment.status === filter;
}

export default function AppointmentsClient({ business, staff, initialAppointments, initialFilter, now }: Props) {
  const [appointments, setAppointments] = useState(initialAppointments);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState<NoticeState>(null);
  const [savingId, setSavingId] = useState("");
  const [movingId, setMovingId] = useState("");

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const found = appointments.filter((item) =>
      matches(item, filter, now) &&
      [item.customer_name, item.customer_email, item.customer_phone, item.service_name, item.staff_name].join(" ").toLowerCase().includes(term));
    // Upcoming reads soonest first; everything else reads latest first.
    return found.sort((a, b) => (filter === "upcoming" ? 1 : -1) * a.start_at.localeCompare(b.start_at));
  }, [appointments, filter, search, now]);

  async function update(appointment: OwnerAppointment, changes: Record<string, string>, done: string) {
    setSavingId(appointment.id);
    setNotice(null);
    try {
      const result = await sendJson(`/api/businesses/${business.id}/appointments/${appointment.id}`, "PATCH", changes);
      setAppointments((current) => current.map((item) => (item.id === appointment.id ? { ...item, ...result.appointment } : item)));
      setNotice({ text: done, failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSavingId("");
    }
  }

  function cancel(appointment: OwnerAppointment) {
    if (!window.confirm(`Cancel ${appointment.customer_name}'s appointment on ${formatDateTime(appointment.start_at, business.timezone)}?`)) return;
    void update(appointment, { status: "cancelled" }, `${appointment.customer_name}'s appointment is cancelled.`);
  }

  function moved(appointment: OwnerAppointment, changes: Pick<OwnerAppointment, "start_at" | "end_at" | "staff_id" | "staff_name">) {
    setAppointments((current) => current.map((item) => (item.id === appointment.id ? { ...item, ...changes } : item)));
    setMovingId("");
    setNotice({ text: `${appointment.customer_name} is moved to ${formatDateTime(changes.start_at, business.timezone)}${changes.staff_name ? ` with ${changes.staff_name}` : ""}.`, failed: false });
  }

  return (
    <>
      <PageHeader title="Appointments" description={`Times are in ${business.timezone}.`} />
      <Notice notice={notice} />
      <input type="search" aria-label="Search appointments" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={staff.length ? "Search name, phone, service or team member" : "Search name, phone, email or service"} className={inputClass} />
      <div className="my-5 flex gap-2 overflow-x-auto pb-1">
        {(Object.keys(FILTERS) as Filter[]).map((key) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-semibold ${filter === key ? "bg-[#17221d] text-white" : "border border-[#d5dfd0] bg-white text-[#4a5a4f]"}`}>{FILTERS[key]}</button>
        ))}
      </div>

      {visible.length === 0 ? <EmptyState title="No appointments here">Bookings that match will appear on this page.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((item) => {
            const open = item.status !== "cancelled" && item.status !== "completed";
            const started = Date.parse(item.start_at) <= now;
            const saving = savingId === item.id;
            return (
              <article key={item.id} className={`${cardClass} flex flex-col`}>
                <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">{item.customer_name}</h2><StatusBadge status={item.status} /></div>
                <p className="mt-2 text-sm font-semibold">{formatDateTime(item.start_at, business.timezone)} – {formatTime(item.end_at, business.timezone)}</p>
                <p className={`mt-1 text-sm ${mutedText}`}>{describeVisit(item.service_name, item.staff_name)}{item.source === "whatsapp" && " · booked on WhatsApp"}</p>
                <p className={`mb-4 mt-3 break-all text-sm ${mutedText}`}>
                  {item.customer_phone ? <a href={`tel:${item.customer_phone}`} className="font-semibold !text-[#315c39] !underline">{item.customer_phone}</a> : "No phone number"}
                  {item.customer_email && <> · {item.customer_email}</>}
                </p>
                <div className="mt-auto flex flex-wrap gap-2">
                  {open && started && <button type="button" disabled={saving} onClick={() => update(item, { status: "completed" }, `${item.customer_name}'s appointment is completed.`)} className={smallButton}>Mark completed</button>}
                  {open && <button type="button" disabled={saving} onClick={() => setMovingId(item.id)} className={smallButton}>Reschedule</button>}
                  {open && <button type="button" disabled={saving} onClick={() => cancel(item)} className={`${smallButton} !text-[#9b3232]`}>Cancel</button>}
                  {item.status === "cancelled" && !started && <button type="button" disabled={saving} onClick={() => update(item, { status: "confirmed" }, `${item.customer_name}'s appointment is confirmed again.`)} className={smallButton}>Restore</button>}
                </div>
                {movingId === item.id && <MoveForm businessId={business.id} timezone={business.timezone} appointment={item} staff={staff} onMoved={(changes) => moved(item, changes)} onClose={() => setMovingId("")} />}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
