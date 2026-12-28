"use client";

import { type FormEvent, useState } from "react";
import { type Plan, includesAi, includesWhatsApp } from "@/lib/plans";
import type { NotificationSettings } from "@/lib/notifications/settings";
import { cardClass, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, PageHeader, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";

type Switch = Exclude<keyof NotificationSettings, "reminder_hours">;

const MESSAGES: [Switch, string, string][] = [
  ["email_booking_confirmation", "Booking confirmation", "Sent as soon as someone is booked, by you or online."],
  ["email_status_updates", "Changes and cancellations", "Sent when an appointment is moved or cancelled."],
  ["hour_reminder", "Reminder 1 hour before", "Sent by SMS and WhatsApp."],
  ["email_reminders", "Earlier reminder", "Sent by email, at the time you choose below. WhatsApp uses this one only if the 1-hour reminder is off."],
];
const REMINDER_HOURS = [1, 2, 6, 12, 24, 48, 72];

type Props = { businessId: string; plan: Plan; smsReady: boolean; ownerEmail: string; initialSettings: NotificationSettings };

export default function NotificationsClient({ businessId, plan, smsReady, ownerEmail, initialSettings }: Props) {
  const [settings, setSettings] = useState(initialSettings);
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

  function option(key: Switch, title: string, description: string, locked = false) {
    return (
      <label key={key} className={`flex items-start justify-between gap-4 rounded-2xl border border-[#e2e9df] p-4 ${locked ? "bg-[#f7f8f5]" : "cursor-pointer"}`}>
        <span><span className="block text-sm font-semibold">{title}</span><span className={`mt-1 block text-sm ${mutedText}`}>{description}</span></span>
        <input type="checkbox" disabled={locked} checked={!locked && settings[key]} onChange={(event) => setSettings({ ...settings, [key]: event.target.checked })} className="mt-1 h-5 w-5 shrink-0 accent-[#315c39]" />
      </label>
    );
  }

  const notInPlan = "Not in your plan. Contact Appointly to add it.";
  const whatsApp = includesWhatsApp(plan);

  return (
    <>
      <PageHeader title="Notifications" description="Choose how and when your customers hear from you." />
      <Notice notice={notice} />
      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <form onSubmit={save} className={cardClass}>
          <h2 className="text-lg font-semibold">How to send</h2>
          <div className="mt-4 grid gap-3">
            {option("send_email", "Email", "To customers who gave an email address.")}
            {option("send_sms", "SMS", smsReady ? "To Indian mobile numbers. Best kept for important messages: there is a daily limit." : "SMS is not set up yet. Contact Appointly to start using it.", !smsReady)}
            {option("send_whatsapp", "WhatsApp", whatsApp ? "From your own number, to customers who have messaged it." : notInPlan, !whatsApp)}
          </div>
          <h2 className="mt-7 text-lg font-semibold">What to send</h2>
          <div className="mt-4 grid gap-3">
            {MESSAGES.map(([key, title, description]) => option(key, title, description))}
            <label className={labelClass}>Send the earlier reminder
              <select value={settings.reminder_hours} disabled={!settings.email_reminders} onChange={(event) => setSettings({ ...settings, reminder_hours: Number(event.target.value) })} className={inputClass}>
                {hours.map((value) => <option key={value} value={value}>{value} {value === 1 ? "hour" : "hours"} before</option>)}
              </select>
            </label>
          </div>
          <h2 className="mt-7 text-lg font-semibold">AI receptionist</h2>
          <div className="mt-4 grid gap-3">
            {option("ai_receptionist", "Let customers book by WhatsApp chat", includesAi(plan) ? "The assistant answers messages and books for you. When it is off, you answer them yourself." : notInPlan, !includesAi(plan))}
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
