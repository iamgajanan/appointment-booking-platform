"use client";

import { type FormEvent, useState } from "react";
import { cardClass, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, primaryButton, sendJson } from "@/components/dashboard/ui";

type Settings = { appointment_duration_minutes: number; slot_interval_minutes: number; buffer_minutes: number; advance_booking_days: number; cancellation_notice_hours: number };

const RULES = [
  { key: "slotIntervalMinutes", label: "Offer a start time every", unit: "minutes", options: [5, 10, 15, 20, 30, 45, 60] },
  { key: "bufferMinutes", label: "Gap between appointments", unit: "minutes", options: [0, 5, 10, 15, 20, 30, 45, 60] },
  { key: "advanceBookingDays", label: "How far ahead customers can book", unit: "days", options: [7, 14, 30, 60, 90, 180, 365] },
  { key: "cancellationNoticeHours", label: "Latest a customer can cancel or move", unit: "hours before", options: [0, 1, 2, 4, 6, 12, 24, 48, 72] },
  { key: "appointmentDurationMinutes", label: "Length when no service is chosen", unit: "minutes", options: [15, 30, 45, 60, 90, 120] },
] as const;

export default function BookingRules({ businessId, initialSettings }: { businessId: string; initialSettings: Settings | null }) {
  const [settings, setSettings] = useState({
    appointmentDurationMinutes: initialSettings?.appointment_duration_minutes ?? 30,
    slotIntervalMinutes: initialSettings?.slot_interval_minutes ?? 30,
    bufferMinutes: initialSettings?.buffer_minutes ?? 0,
    advanceBookingDays: initialSettings?.advance_booking_days ?? 30,
    cancellationNoticeHours: initialSettings?.cancellation_notice_hours ?? 2,
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/businesses/${businessId}/booking-settings`, "PUT", settings);
      setNotice({ text: "Booking rules saved.", failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="booking-rules" className={cardClass}>
      <h2 id="booking-rules" className="text-lg font-semibold">Booking rules</h2>
      <p className={`mb-5 mt-1 text-sm ${mutedText}`}>These apply to every service.</p>
      <form onSubmit={save}>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {RULES.map(({ key, label, unit, options }) => {
            const value = settings[key];
            const choices = (options as readonly number[]).includes(value) ? options : [value, ...options];
            return (
              <label key={key} className={labelClass}>{label}
                <select value={value} onChange={(event) => setSettings({ ...settings, [key]: Number(event.target.value) })} className={inputClass}>
                  {choices.map((choice) => <option key={choice} value={choice}>{choice} {unit}</option>)}
                </select>
              </label>
            );
          })}
        </div>
        <div className="mt-5"><Notice notice={notice} /></div>
        <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save booking rules"}</button>
      </form>
    </section>
  );
}
