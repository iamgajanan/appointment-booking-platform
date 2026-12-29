"use client";

import { useState } from "react";
import { createDays, type DbHour, HoursEditor, toHours } from "@/components/dashboard/hours-editor";
import { cardClass, failure, mutedText, Notice, type NoticeState, primaryButton, sendJson } from "@/components/dashboard/ui";

export default function WeeklyHours({ businessId, initialHours }: { businessId: string; initialHours: DbHour[] }) {
  const [days, setDays] = useState(() => createDays(initialHours));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/businesses/${businessId}/hours`, "PUT", { hours: toHours(days) });
      setNotice({ text: "Working hours saved successfully.", failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="weekly-hours" className={cardClass}>
      <h2 id="weekly-hours" className="text-xl font-semibold">Opening hours</h2>
      <p className={`mb-5 mt-1 text-sm ${mutedText}`}>Use “Add break” for lunch, then adjust the times. Save when you are done.</p>
      <HoursEditor days={days} onChange={setDays} />
      <div className="mt-5"><Notice notice={notice} /></div>
      <button type="button" onClick={save} disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save working hours"}</button>
    </section>
  );
}
