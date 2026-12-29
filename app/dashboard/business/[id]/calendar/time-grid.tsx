"use client";

import { useEffect, useRef } from "react";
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
  showStaff: boolean;
  onAdd: (date: string, minutes: number) => void;
  onSelect: (selected: Selected) => void;
  onChooseDay: (date: string) => void;
};

export default function TimeGrid({ days, chosen, today, nowMinutes, showStaff, onAdd, onSelect, onChooseDay }: Props) {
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
    <div ref={scroller} className="max-h-[68dvh] overflow-auto rounded-3xl border border-[#e2e9df] bg-white">
      <div className={`grid ${days.length > 1 ? "min-w-[820px] grid-cols-[56px_repeat(7,1fr)]" : "grid-cols-[56px_1fr]"}`}>
        <div className="sticky left-0 top-0 z-30 border-b border-r border-[#e2e9df] bg-white" />
        {days.map((day) => (
          <div key={day.date} className="sticky top-0 z-20 border-b border-[#e2e9df] bg-white px-2 py-2 text-center text-xs">
            {days.length > 1
              ? <button type="button" onClick={() => onChooseDay(day.date)} className={`rounded-full px-3 py-1.5 font-semibold ${day.date === today ? "bg-[#17221d] text-white" : "hover:bg-[#f1f5ee]"}`}>{formatDay(day.date, { weekday: "short", day: "numeric" })}</button>
              : <span className="font-semibold">{day.appointments.length} booked</span>}
            {day.closed && <p className="mt-1 truncate text-[#7a5410]">{day.closed}</p>}
          </div>
        ))}

        <div className="sticky left-0 z-10 border-r border-[#e2e9df] bg-white" style={{ height: top(last * 60) - offset }}>
          {hours.map((hour) => <span key={hour} className="absolute right-2 text-[11px] text-[#5f6d63]" style={{ top: top(hour * 60) - offset + 2 }}>{formatMinutes(hour * 60).replace(":00", "")}</span>)}
        </div>
        {days.map((day) => (
          <div key={day.date} className="relative border-r border-[#edf1ea] bg-[#eef0ec] last:border-r-0" style={{ height: top(last * 60) - offset }}>
            {day.open.map((range) => <div key={range.from} className="absolute inset-x-0 bg-white" style={{ top: top(range.from) - offset, height: top(range.to - range.from) }} />)}
            {hours.map((hour) => <div key={hour} className="absolute inset-x-0 border-t border-[#e6ebe3]" style={{ top: top(hour * 60) - offset }} />)}

            {hours.flatMap((hour) => [hour * 60, hour * 60 + CELL]).map((minutes) => {
              const taken = [...day.appointments, ...day.blocks].some((item) => item.from < minutes + CELL && item.to > minutes);
              return taken ? null : (
                // The Add button does the same for keyboards, without a tab stop for every half hour.
                <button key={minutes} type="button" tabIndex={-1} aria-label={`Add on ${formatDay(day.date, { weekday: "long", day: "numeric", month: "long" })} at ${formatMinutes(minutes)}`} onClick={() => onAdd(day.date, minutes)} className="group absolute inset-x-0.5 rounded-lg text-left hover:bg-[#dcefd5]" style={{ top: top(minutes) - offset + 1, height: top(CELL) - 2 }}>
                  <span aria-hidden className="hidden px-2 text-xs font-semibold text-[#315c39] group-hover:inline">+ {formatMinutes(minutes)}</span>
                </button>
              );
            })}

            {day.blocks.map(({ item, from, to }) => (
              <button key={item.id} type="button" onClick={() => onSelect({ block: item })} className="blocked absolute inset-x-1 overflow-hidden rounded-lg border border-[#c5cbc1] px-2 py-1 text-left text-xs font-semibold text-[#3f4a42]" style={{ top: top(from) - offset + 1, height: top(to - from) - 2 }}>
                {item.reason || "Blocked"} <span className="font-normal">{formatMinutes(from)}</span>
              </button>
            ))}
            {inLanes(day.appointments).map(({ item, from, to, left, width }) => (
              <button key={item.id} type="button" onClick={() => onSelect({ appointment: item })} className={`absolute overflow-hidden rounded-lg border-l-4 px-2 py-0.5 text-left text-xs leading-4 shadow-sm transition-shadow hover:shadow-md ${item.status === "completed" ? "border-[#5d8f55] bg-[#d8ebd0] text-[#1f4527]" : "border-[#4a86c0] bg-[#d9e9fa] text-[#173c60]"}`} style={{ left, width, top: top(from) - offset + 1, height: Math.max(20, top(to - from) - 2) }}>
                <strong className="block truncate">{item.customer_name}</strong>
                <span className="block truncate">{formatMinutes(from)} · {showStaff && item.staff_name ? `${item.staff_name} · ` : ""}{item.service_name}</span>
              </button>
            ))}
            {day.date === today && nowMinutes >= first * 60 && nowMinutes <= last * 60 && (
              <div aria-hidden className="pointer-events-none absolute inset-x-0 z-[5] border-t-2 border-[#d64545]" style={{ top: top(nowMinutes) - offset }}><span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-[#d64545]" /></div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
