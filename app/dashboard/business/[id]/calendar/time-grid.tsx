"use client";

import { useEffect, useRef } from "react";
import type { StaffMember } from "@/lib/booking/staff";
import { COMPLETED_COLOR, personColor } from "@/lib/calendar/colors";
import { formatDay } from "@/lib/calendar/dates";
import type { CalendarDay, Selected } from "./calendar-client";

const HOUR_HEIGHT = 72;
const CELL = 30;
const GUTTER = 56;
const top = (minutes: number) => (minutes / 60) * HOUR_HEIGHT;

function formatMinutes(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** Whole hours that cover opening times and everything booked. */
function visibleHours(days: CalendarDay[]) {
  const ranges = days.flatMap((day) => [...day.open, ...day.appointments, ...day.blocks]);
  if (ranges.length === 0) return { first: 9, last: 18 };
  return {
    first: Math.floor(Math.min(...ranges.map((range) => range.from)) / 60),
    last: Math.ceil(Math.max(...ranges.map((range) => range.to)) / 60),
  };
}

/** Places entries that overlap side by side, as when two people work at the same time. */
function inLanes<Entry extends { from: number; to: number }>(entries: Entry[]) {
  const placed: (Entry & { left: string; width: string })[] = [];
  let group: { entry: Entry; lane: number }[] = [];
  let ends: number[] = [];
  const finish = () => {
    const width = 100 / ends.length;
    placed.push(...group.map(({ entry, lane }) => ({ ...entry, left: `calc(${lane * width}% + 4px)`, width: `calc(${width}% - 8px)` })));
    group = [];
    ends = [];
  };
  for (const entry of [...entries].sort((a, b) => a.from - b.from)) {
    if (ends.length && ends.every((end) => end <= entry.from)) finish();
    const free = ends.findIndex((end) => end <= entry.from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = entry.to;
    group.push({ entry, lane });
  }
  if (group.length) finish();
  return placed;
}

type Props = {
  days: CalendarDay[];
  chosen: string;
  today: string;
  nowMinutes: number;
  staff: StaffMember[];
  showStaff: boolean;
  onAdd: (date: string, minutes: number) => void;
  onSelect: (selected: Selected) => void;
  onChooseDay: (date: string) => void;
};

export default function TimeGrid({ days, chosen, today, nowMinutes, staff, showStaff, onAdd, onSelect, onChooseDay }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const { first, last } = visibleHours(days);
  const hours = Array.from({ length: last - first }, (_, index) => first + index);
  const offset = top(first * 60);
  const showsToday = days.some((day) => day.date === today);

  // Start at the current time, or at the first booking on other days. Only when these days first appear.
  const firstBooking = Math.min(...days.flatMap((day) => day.appointments.map((item) => item.from)));
  const target = showsToday ? nowMinutes : Number.isFinite(firstBooking) ? firstBooking : first * 60;
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    box.scrollTop = Math.max(0, top(target) - offset - HOUR_HEIGHT);
    // On a phone a week is wider than the screen, so bring the chosen day into view.
    box.scrollLeft = days.findIndex((day) => day.date === chosen) * ((box.scrollWidth - GUTTER) / days.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={scroller} className={`max-h-[68dvh] overflow-auto rounded-xl border border-border bg-card [scrollbar-width:thin] ${days.length > 1 ? "lg:max-h-[max(20rem,calc(100dvh-12rem))]" : "lg:max-h-[max(20rem,calc(100dvh-18rem))]"}`}>
      <div className={`grid ${days.length > 1 ? "min-w-[820px] grid-cols-[56px_repeat(7,1fr)]" : "grid-cols-[56px_1fr]"}`}>
        <div className="sticky left-0 top-0 z-30 border-b border-r border-border bg-card" />
        {days.map((day) => (
          <div key={day.date} className="sticky top-0 z-20 border-b border-border bg-card px-2 py-2 text-center text-xs">
            {days.length > 1
              ? <button type="button" onClick={() => onChooseDay(day.date)} className={`rounded-full px-3 py-1.5 font-semibold ${day.date === today ? "bg-primary text-white" : "hover:bg-muted"}`}>{formatDay(day.date, { weekday: "short", day: "numeric" })}</button>
              : <span className="font-semibold">{day.appointments.length} booked</span>}
            {day.closed && <p className="mt-1 truncate text-warning-foreground">{day.closed}</p>}
          </div>
        ))}

        <div className="sticky left-0 z-10 border-r border-border bg-card" style={{ height: top(last * 60) - offset }}>
          {hours.map((hour) => <span key={hour} className="absolute right-2 text-[11px] text-muted-foreground" style={{ top: top(hour * 60) - offset + 2 }}>{formatMinutes(hour * 60).replace(":00", "")}</span>)}
        </div>
        {days.map((day) => (
          <div key={day.date} className="relative border-r border-border bg-muted last:border-r-0" style={{ height: top(last * 60) - offset }}>
            {day.open.map((range) => <div key={range.from} className="absolute inset-x-0 bg-card" style={{ top: top(range.from) - offset, height: top(range.to - range.from) }} />)}
            {hours.map((hour) => <div key={hour} className="absolute inset-x-0 border-t border-border" style={{ top: top(hour * 60) - offset }} />)}

            {hours.flatMap((hour) => [hour * 60, hour * 60 + CELL]).map((minutes) => {
              const taken = [...day.appointments, ...day.blocks].some((item) => item.from < minutes + CELL && item.to > minutes);
              return taken ? null : (
                // The Add button does the same for keyboards, without a tab stop for every half hour.
                <button key={minutes} type="button" tabIndex={-1} aria-label={`Add on ${formatDay(day.date, { weekday: "long", day: "numeric", month: "long" })} at ${formatMinutes(minutes)}`} onClick={() => onAdd(day.date, minutes)} className="group absolute inset-x-0.5 rounded-lg text-left hover:bg-accent" style={{ top: top(minutes) - offset + 1, height: top(CELL) - 2 }}>
                  <span aria-hidden className="hidden px-2 text-xs font-semibold text-primary group-hover:inline">+ {formatMinutes(minutes)}</span>
                </button>
              );
            })}

            {day.blocks.map(({ item, from, to }) => (
              <button key={item.id} type="button" onClick={() => onSelect({ block: item })} className="blocked absolute inset-x-1 overflow-hidden rounded-lg border border-border px-2 py-1 text-left text-xs font-semibold text-muted-foreground" style={{ top: top(from) - offset + 1, height: top(to - from) - 2 }}>
                {item.reason || "Blocked"} <span className="font-normal">{formatMinutes(from)}</span>
              </button>
            ))}
            {inLanes(day.appointments).map(({ item, from, to, left, width }) => (
              <button key={item.id} type="button" onClick={() => onSelect({ appointment: item })} className={`absolute overflow-hidden rounded-md border-l-4 px-2 py-0.5 text-left text-[12px] leading-[16px] hover:brightness-95 ${(item.status === "completed" ? COMPLETED_COLOR : personColor(staff, item.staff_id)).entry}`} style={{ left, width, top: top(from) - offset + 1, height: Math.max(20, top(to - from) - 2) }}>
                <strong className="block truncate">{item.customer_name}</strong>
                <span className="block truncate">{formatMinutes(from)} · {showStaff && item.staff_name ? `${item.staff_name} · ` : ""}{item.service_name}</span>
              </button>
            ))}
            {day.date === today && nowMinutes >= first * 60 && nowMinutes <= last * 60 && (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-destructive" style={{ top: top(nowMinutes) - offset }}><span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-destructive" /></div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
