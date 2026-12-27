import { formatDay, monthGrid } from "@/lib/calendar/dates";
import type { CalendarDay } from "./calendar-client";

const SHOWN = 2;

export default function MonthGrid({ date, today, describeDay, onChoose }: { date: string; today: string; describeDay: (date: string) => CalendarDay; onChoose: (date: string) => void }) {
  const days = monthGrid(date).map(describeDay);
  return (
    <div className="overflow-hidden rounded-3xl border border-[#e2e9df] bg-white">
      <div className="grid grid-cols-7 border-b border-[#e2e9df] text-center text-xs font-semibold text-[#5f6d63]">
        {days.slice(0, 7).map((day) => <span key={day.date} className="py-3">{formatDay(day.date, { weekday: "short" })}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const count = day.appointments.length;
          const label = `${formatDay(day.date, { day: "numeric", month: "long" })}, ${count} booked${day.closed ? `, ${day.closed}` : ""}`;
          return (
            <button key={day.date} type="button" aria-label={label} onClick={() => onChoose(day.date)} className={`flex min-h-16 min-w-0 flex-col items-stretch gap-1 border-b border-r border-[#edf1ea] p-1.5 text-left text-xs transition-colors hover:bg-[#edf6e9] sm:min-h-28 sm:p-2 ${day.closed ? "bg-[#eef0ec]" : ""} ${day.date.slice(0, 7) === date.slice(0, 7) ? "" : "opacity-50"}`}>
              <span className={`grid h-7 w-7 place-items-center rounded-full font-semibold ${day.date === today ? "bg-[#17221d] text-white" : ""}`}>{Number(day.date.slice(8))}</span>
              {count > 0 && <span className="rounded-md bg-[#d9e9fa] text-center font-semibold text-[#173c60] sm:hidden">{count}</span>}
              {day.appointments.slice(0, SHOWN).map(({ item }) => <span key={item.id} className={`hidden truncate rounded-md px-1.5 py-0.5 sm:block ${item.status === "completed" ? "bg-[#d8ebd0] text-[#1f4527]" : "bg-[#d9e9fa] text-[#173c60]"}`}>{item.customer_name}</span>)}
              {count > SHOWN && <span className="hidden text-[#5f6d63] sm:block">+{count - SHOWN} more</span>}
              {day.closed && day.closed !== "Closed" && <span className="hidden truncate text-[#7a5410] sm:block">{day.closed}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
