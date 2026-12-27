"use client";

import { useState } from "react";
import { cardClass, failure, mutedText, Notice, type NoticeState, primaryButton, sendJson } from "@/components/dashboard/ui";
import { addBreak, type Period } from "@/lib/booking/hours";

type DbHour = { day_of_week: number; start_time: string; end_time: string };
type Day = { dayOfWeek: number; name: string; periods: Period[] };

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// The clock icon would hide AM/PM on a narrow phone, where tapping the field opens the picker anyway.
const timeClass = "min-w-0 rounded-lg border border-[#d5dfd0] bg-white px-2 py-2.5 text-base max-sm:[&::-webkit-calendar-picker-indicator]:hidden sm:text-sm";

/** Monday first, as people plan a week. */
function createDays(hours: DbHour[]): Day[] {
  return [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => ({
    dayOfWeek,
    name: DAY_NAMES[dayOfWeek],
    periods: hours
      .filter((hour) => hour.day_of_week === dayOfWeek)
      .map((hour) => ({ startTime: hour.start_time.slice(0, 5), endTime: hour.end_time.slice(0, 5) })),
  }));
}

export default function WeeklyHours({ businessId, initialHours }: { businessId: string; initialHours: DbHour[] }) {
  const [days, setDays] = useState(() => createDays(initialHours));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  function setPeriods(dayOfWeek: number, change: (periods: Period[]) => Period[]) {
    setDays((current) => current.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, periods: change(day.periods) } : day)));
  }

  function setTime(dayOfWeek: number, index: number, field: keyof Period, value: string) {
    setPeriods(dayOfWeek, (periods) => periods.map((period, position) => (position === index ? { ...period, [field]: value } : period)));
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      const hours = days.flatMap((day) => day.periods.map((period) => ({ dayOfWeek: day.dayOfWeek, ...period })));
      await sendJson(`/api/businesses/${businessId}/hours`, "PUT", { hours });
      setNotice({ text: "Working hours saved successfully.", failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="weekly-hours" className={cardClass}>
      <h2 id="weekly-hours" className="text-lg font-semibold">Opening hours</h2>
      <p className={`mb-5 mt-1 text-sm ${mutedText}`}>Use “Add break” for lunch, then adjust the times. Save when you are done.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {days.map((day) => (
          <div key={day.dayOfWeek} className="rounded-2xl border border-[#e2e9df] bg-[#fbfcfa] p-4">
            <div className="flex items-center justify-between gap-3">
              <div><h3 className="font-semibold">{day.name}</h3>{day.periods.length === 0 && <p className={`text-xs ${mutedText}`}>Closed</p>}</div>
              <button type="button" onClick={() => setPeriods(day.dayOfWeek, (periods) => (periods.length ? addBreak(periods) : [{ startTime: "10:00", endTime: "18:00" }]))} className="rounded-full border border-[#d5dfd0] bg-white px-3 py-2.5 text-xs font-bold text-[#315c39]">{day.periods.length ? "+ Add break" : "+ Open this day"}</button>
            </div>
            {day.periods.length > 0 && (
              <div className="mt-3 space-y-2">
                {day.periods.map((period, index) => (
                  <div key={index} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
                    <input type="time" aria-label={`${day.name} period ${index + 1} opens`} value={period.startTime} onChange={(event) => setTime(day.dayOfWeek, index, "startTime", event.target.value)} className={timeClass} />
                    <span aria-hidden className={`text-xs ${mutedText}`}>to</span>
                    <input type="time" aria-label={`${day.name} period ${index + 1} closes`} value={period.endTime} onChange={(event) => setTime(day.dayOfWeek, index, "endTime", event.target.value)} className={timeClass} />
                    <button type="button" onClick={() => setPeriods(day.dayOfWeek, (periods) => periods.filter((_, position) => position !== index))} aria-label={`Remove ${day.name} period ${index + 1}`} className="grid h-10 w-10 place-items-center rounded-lg text-[#9b3232] hover:bg-[#fff0f0]">×</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-5"><Notice notice={notice} /></div>
      <button type="button" onClick={save} disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save working hours"}</button>
    </section>
  );
}
