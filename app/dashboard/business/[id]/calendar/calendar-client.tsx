"use client";

import { CaretLeft, CaretRight, Plus } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Shimmer } from "@/components/dashboard/skeleton";
import { failure, Notice, type NoticeState, primaryButton, secondaryButton, sendJson, chipClass } from "@/components/dashboard/ui";
import { dayOfWeek, toLocal, todayIn } from "@/lib/booking/availability";
import { overlapPeriods } from "@/lib/booking/hours";
import type { StaffHour, StaffMember } from "@/lib/booking/staff";
import { COMPLETED_COLOR, personColor } from "@/lib/calendar/colors";
import { addDays, addMonths, formatDay, spanOnDate, weekOf } from "@/lib/calendar/dates";
import { type View, VIEWS } from "@/lib/calendar/views";
import type { OwnerAppointment } from "@/lib/dashboard/appointments";
import type { CalendarMonth, TimeBlock } from "@/lib/dashboard/calendar";
import DetailsDialog from "./details-dialog";
import EntryDialog from "./entry-dialog";
import MonthGrid from "./month-grid";
import TimeGrid from "./time-grid";

export type Service = { id: string; name: string; duration_minutes: number };
type Hour = { day_of_week: number; start_time: string; end_time: string };
type Closure = { id: string; starts_on: string; ends_on: string; reason: string | null };
type Range = { from: number; to: number };
/** One day, ready to draw. Times are minutes of the business's day. */
export type CalendarDay = {
  date: string;
  closed: string | null;
  open: Range[];
  appointments: (Range & { item: OwnerAppointment })[];
  blocks: (Range & { item: TimeBlock })[];
};
export type Selected = { appointment: OwnerAppointment } | { block: TimeBlock };

type Props = {
  businessId: string;
  timezone: string;
  initialNow: number;
  initialView: View;
  initialDate: string;
  initialMonth: CalendarMonth;
  hours: Hour[];
  closures: Closure[];
  services: Service[];
  staff: StaffMember[];
  staffHours: StaffHour[];
};

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const iconButton = "grid size-11 place-items-center rounded-lg border border-input bg-card hover:bg-muted";

export default function CalendarClient({ businessId, timezone, initialNow, initialView, initialDate, initialMonth, hours, closures, services, staff, staffHours }: Props) {
  const [view, setView] = useState(initialView);
  const [date, setDate] = useState(initialDate);
  /** Whose calendar to show. Empty shows everyone. */
  const [person, setPerson] = useState("");
  const [now, setNow] = useState(initialNow);
  const [months, setMonths] = useState<Record<string, CalendarMonth>>({ [initialMonth.month]: initialMonth });
  const [adding, setAdding] = useState<{ date: string; minutes: number } | null>(null);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [notice, setNotice] = useState<NoticeState>(null);

  const month = date.slice(0, 7);
  const data = months[month];
  const today = todayIn(timezone, now);

  async function load(wanted: string, replaceAll: boolean) {
    try {
      const result: CalendarMonth = await sendJson(`/api/businesses/${businessId}/calendar?month=${wanted}`, "GET");
      setMonths((current) => (replaceAll ? { [wanted]: result } : { ...current, [wanted]: result }));
    } catch (error) {
      setNotice(failure(error));
    }
  }

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  /** Keeps the address in step, so refreshing or going back shows the same days. */
  function show(nextView: View, nextDate: string) {
    setView(nextView);
    setDate(nextDate);
    setNotice(null);
    const nextMonth = nextDate.slice(0, 7);
    if (!months[nextMonth]) void load(nextMonth, false);
    window.history.replaceState(null, "", `?view=${nextView}&date=${nextDate}`);
  }

  function step(direction: 1 | -1) {
    show(view, view === "month" ? addMonths(date, direction) : addDays(date, direction * (view === "week" ? 7 : 1)));
  }

  function changed(text: string) {
    setAdding(null);
    setSelected(null);
    setNotice({ text, failed: false });
    // Other months may have changed too, for example after a move.
    void load(month, true);
  }

  const describeDay = useCallback((day: string): CalendarDay => {
    const closure = closures.find((item) => item.starts_on <= day && item.ends_on >= day);
    const own = staffHours.filter((hour) => hour.staff_id === person);
    const onDay = (hour: Hour) => hour.day_of_week === dayOfWeek(day);
    const periods = own.length ? overlapPeriods(hours.filter(onDay), own.filter(onDay)) : hours.filter(onDay);
    const concerns = (item: { staff_id: string | null }) => !person || !item.staff_id || item.staff_id === person;
    const open = periods.map((hour) => ({ from: minutesOf(hour.start_time), to: minutesOf(hour.end_time) }));
    const place = <Item extends { start_at: string; end_at: string }>(items: Item[]) => items.flatMap((item) => {
      const span = spanOnDate(item, day, timezone);
      return span ? [{ ...span, item }] : [];
    });
    return {
      date: day,
      closed: closure ? closure.reason || "Day off" : open.length ? null : hours.some(onDay) ? "Not working" : "Closed",
      open: closure ? [] : open,
      appointments: place((data?.appointments ?? []).filter(concerns)).sort((a, b) => a.from - b.from || (a.item.staff_name ?? "").localeCompare(b.item.staff_name ?? "")),
      blocks: place((data?.blocks ?? []).filter(concerns)),
    };
  }, [closures, data, hours, person, staffHours, timezone]);

  const week = useMemo(() => weekOf(date).map(describeDay), [date, describeDay]);
  const title = view === "month" ? formatDay(date, { month: "long", year: "numeric" })
    : view === "day" ? formatDay(date, { weekday: "long", day: "numeric", month: "long" })
      : `${formatDay(week[0].date, { day: "numeric", month: "short" })} – ${formatDay(week[6].date, { day: "numeric", month: "short", year: "numeric" })}`;

  function addFromToolbar() {
    // The next half hour today, or opening time on another day.
    const nextHalfHour = Math.min(23.5 * 60, Math.ceil(toLocal(now, timezone).minutes / 30) * 30);
    setAdding({ date, minutes: date === today ? nextHalfHour : describeDay(date).open[0]?.from ?? 10 * 60 });
  }

  return (
    <>
      {/* One row on computers. On phones the title and Add come first, and the rest goes below. */}
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3 sm:gap-x-4 max-lg:justify-between">
        <h1 className="min-w-0 text-3xl font-bold tracking-[-0.02em] max-lg:basis-[calc(100%-7.5rem)] sm:text-4xl lg:mr-auto">{title}</h1>
        <div className="flex items-center gap-1.5 sm:gap-2 max-lg:order-1">
          <button type="button" aria-label={`Previous ${view}`} onClick={() => step(-1)} className={iconButton}><CaretLeft aria-hidden /></button>
          <button type="button" aria-label={`Next ${view}`} onClick={() => step(1)} className={iconButton}><CaretRight aria-hidden /></button>
          <button type="button" onClick={() => show(view, today)} className={`${secondaryButton} max-sm:px-2.5`}>Today</button>
        </div>
        <div role="group" aria-label="View" className="flex rounded-lg border border-input bg-card p-1 max-lg:order-1">
          {(Object.keys(VIEWS) as View[]).map((key) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => show(key, date)} className={`min-h-9 rounded-md px-1.5 sm:px-3.5 text-sm font-semibold transition-colors ${view === key ? "bg-foreground text-white" : "text-muted-foreground hover:text-foreground"}`}>{VIEWS[key]}</button>
          ))}
        </div>
        <button type="button" onClick={addFromToolbar} className={`${primaryButton} flex items-center gap-2`}><Plus aria-hidden weight="bold" /> Add</button>
      </div>
      {staff.length > 1 && (
        <div role="group" aria-label="Show calendar of" className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {[{ id: "", name: "Everyone" }, ...staff].map((member) => (
            <button key={member.id} type="button" aria-pressed={person === member.id} onClick={() => setPerson(member.id)} className={chipClass(person === member.id)}>{member.id && <span aria-hidden className={`size-2.5 rounded-full ${personColor(staff, member.id).dot}`} />}{member.name}</button>
          ))}
        </div>
      )}
      <Notice notice={notice} />

      {view === "day" && (
        <div className="mb-4 grid grid-cols-7 gap-1 sm:gap-2">
          {week.map((day) => (
            <button key={day.date} type="button" aria-pressed={day.date === date} aria-label={`${formatDay(day.date, { weekday: "long", day: "numeric", month: "long" })}, ${day.appointments.length} booked`} onClick={() => show("day", day.date)} className={`grid justify-items-center gap-1 rounded-lg py-2 text-xs transition-colors ${day.date === date ? "border border-foreground bg-foreground text-white" : `border border-border ${day.closed ? "bg-muted text-muted-foreground" : "bg-card hover:border-input"}`}`}>
              <span>{formatDay(day.date, { weekday: "short" })}</span>
              <span className={`text-base font-semibold ${day.date === today && day.date !== date ? "text-primary" : ""}`}>{Number(day.date.slice(8))}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${day.appointments.length ? "bg-marigold" : "bg-transparent"}`} />
            </button>
          ))}
        </div>
      )}

      {!data && notice?.failed ? <button type="button" onClick={() => show(view, date)} className={primaryButton}>Try again</button> : !data ? <div role="status" aria-label="Loading"><Shimmer className="h-[60vh] w-full !rounded-xl" /></div> : (
        <div key={`${view}-${view === "month" ? month : view === "week" ? week[0].date : date}`} className="page-enter">
          {view === "month"
            ? <MonthGrid date={date} today={today} staff={staff} describeDay={describeDay} onChoose={(day) => show("day", day)} />
            : <TimeGrid days={view === "day" ? [describeDay(date)] : week} chosen={date} today={today} staff={staff} showStaff={staff.length > 1 && !person} nowMinutes={toLocal(now, timezone).minutes} onAdd={(day, minutes) => setAdding({ date: day, minutes })} onSelect={setSelected} onChooseDay={(day) => show("day", day)} />}
        </div>
      )}

      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
        {[...(staff.length > 1 ? [] : [[personColor(staff, null).dot, "Booked"]]), [COMPLETED_COLOR.dot, "Completed"], ["blocked", "Blocked by you"], ["bg-border", "Closed"], ["border border-input bg-card", "Free, tap to add"]].map(([color, label]) => (
          <span key={label} className="flex items-center gap-2"><span aria-hidden className={`h-3 w-3 rounded ${color}`} />{label}</span>
        ))}
        <span>Times are in {timezone}.</span>
      </p>

      {adding && <EntryDialog businessId={businessId} timezone={timezone} services={services} staff={staff} person={person} start={adding} onSaved={changed} onClose={() => setAdding(null)} />}
      {selected && <DetailsDialog businessId={businessId} timezone={timezone} now={now} staff={staff} selected={selected} onChanged={changed} onClose={() => setSelected(null)} />}
    </>
  );
}
