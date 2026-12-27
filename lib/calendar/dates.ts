import { dayOfWeek, isCalendarDate, toLocal, zonedTimeToUtc } from "@/lib/booking/availability";

/** Dates here are calendar dates (YYYY-MM-DD) in the business's own timezone, never the browser's. */
export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The same day in another month, or that month's last day when it is shorter. */
export function addMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** The week containing a date, Monday first. */
export function weekOf(date: string) {
  const monday = addDays(date, -((dayOfWeek(date) + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

/** Six full weeks that cover the date's month. */
export function monthGrid(date: string) {
  const [first] = weekOf(`${date.slice(0, 7)}-01`);
  return Array.from({ length: 42 }, (_, index) => addDays(first, index));
}

export function isMonth(value: string) {
  return isCalendarDate(`${value}-01`);
}

export function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** Minutes of the day as HH:MM, for a time input, and back. */
export const toTimeInput = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const fromTimeInput = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));

/** The instant of a business-local time, or null when it doesn't exist or isn't filled in. */
export function localToInstant(date: string, minutes: number, timezone: string) {
  return isCalendarDate(date) && Number.isFinite(minutes) ? zonedTimeToUtc(date, minutes, timezone) : null;
}

type Span = { start_at: string; end_at: string };

/** The part of a booking that falls on a date, in minutes of that day, or null when none does. */
export function spanOnDate(item: Span, date: string, timezone: string) {
  const start = toLocal(item.start_at, timezone);
  const end = toLocal(item.end_at, timezone);
  if (start.date > date || end.date < date) return null;
  const from = start.date < date ? 0 : start.minutes;
  const to = end.date > date ? 24 * 60 : end.minutes;
  return to > from ? { from, to } : null;
}
