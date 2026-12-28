"use client";

import { type FormEvent, useState } from "react";
import { cardClass, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, PageHeader, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";

type Settings = { email_booking_confirmation: boolean; email_status_updates: boolean; email_reminders: boolean; reminder_hours: number; hour_reminder: boolean };

const DEFAULTS: Settings = { email_booking_confirmation: true, email_status_updates: true, email_reminders: true, reminder_hours: 24, hour_reminder: true };
const EMAILS = [
  ["email_booking_confirmation", "Booking confirmation", "Sent as soon as a customer books."],
  ["email_status_updates", "Changes and cancellations", "Sent when an appointment is moved, cancelled or completed."],
  ["email_reminders", "Reminder", "Sent before the appointment, at the time you choose below."],
  ["hour_reminder", "Reminder 1 hour before", "Sent on WhatsApp to customers who have messaged your number, and by SMS where available. Turn it off to send the WhatsApp reminder with the earlier one instead."],
] as const;
const REMINDER_HOURS = [1, 2, 6, 12, 24, 48, 72];

export default function NotificationsClient({ businessId, ownerEmail, initialSettings }: { businessId: string; ownerEmail: string; initialSettings: Settings | null }) {
  const [settings, setSettings] = useState(initialSettings ?? DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const hours = REMINDER_HOURS.includes(settings.reminder_hours) ? REMINDER_HOURS : [settings.reminder_hours, ...REMINDER_HOURS];

  async function run(action: () => Promise<string>) {
    setSaving(true);
    setNotice(null);
    try {
      setNotice({ text: await action(), failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await sendJson(`/api/businesses/${businessId}/notification-settings`, "PATCH", settings);
      return "Settings saved.";
    });
  }

  return (
    <>
      <PageHeader title="Notifications" description="Choose which messages your customers get. They go by email, and on WhatsApp to customers who have messaged your number." />
      <Notice notice={notice} />
      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <form onSubmit={save} className={cardClass}>
          <h2 className="text-lg font-semibold">Messages to customers</h2>
          <div className="mt-4 grid gap-3">
            {EMAILS.map(([key, title, description]) => (
              <label key={key} className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-[#e2e9df] p-4">
                <span><span className="block text-sm font-semibold">{title}</span><span className={`mt-1 block text-sm ${mutedText}`}>{description}</span></span>
                <input type="checkbox" checked={settings[key]} onChange={(event) => setSettings({ ...settings, [key]: event.target.checked })} className="mt-1 h-5 w-5 shrink-0 accent-[#315c39]" />
              </label>
            ))}
            <label className={labelClass}>Send the reminder
              <select value={settings.reminder_hours} disabled={!settings.email_reminders} onChange={(event) => setSettings({ ...settings, reminder_hours: Number(event.target.value) })} className={inputClass}>
                {hours.map((value) => <option key={value} value={value}>{value} {value === 1 ? "hour" : "hours"} before</option>)}
              </select>
            </label>
          </div>
          <button type="submit" disabled={saving} className={`mt-5 ${primaryButton}`}>Save settings</button>
        </form>
        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Emails to you</h2>
          <p className={`mt-2 text-sm ${mutedText}`}>We email <strong className="break-all text-[#17221d]">{ownerEmail}</strong> whenever a customer books, moves or cancels online.</p>
          <button type="button" disabled={saving} onClick={() => run(async () => (await sendJson(`/api/businesses/${businessId}/notifications/test-email`, "POST")).message)} className={`mt-4 ${secondaryButton}`}>Send me a sample email</button>
        </section>
      </div>
    </>
  );
}
