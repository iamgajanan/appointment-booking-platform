type Period = { start_time: string; end_time: string };
type Booked = { start_at: string; end_at: string };
export type Slot = { value: string; label: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isCalendarDate(value: string) {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function dayOfWeek(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function toMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatTime(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/** The wall-clock time in a timezone, expressed as if it were UTC milliseconds. */
function wallClock(instant: number, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

/** An instant as the business's own date and minute of the day. */
export function toLocal(value: string | number, timezone: string) {
  const local = new Date(wallClock(new Date(value).getTime(), timezone));
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** Today's date (YYYY-MM-DD) in the given timezone. */
export function todayIn(timezone: string, now = Date.now()) {
  return new Date(wallClock(now, timezone)).toISOString().slice(0, 10);
}

/** Converts a business-local date and minute of day to a UTC instant, or null when daylight saving skips that time. */
export function zonedTimeToUtc(date: string, minutes: number, timezone: string): number | null {
  const wanted = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  let instant = wanted;
  // The second pass corrects the offset when the first guess lands across a daylight saving change.
  for (let pass = 0; pass < 2; pass += 1) instant += wanted - wallClock(instant, timezone);
  return wallClock(instant, timezone) === wanted ? instant : null;
}

/** UTC range that contains the whole local day, wide enough for any daylight saving change. */
export function localDayBounds(date: string, timezone: string) {
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const offset = wallClock(midnight, timezone) - midnight;
  const margin = 2 * 60 * 60_000;
  return {
    from: new Date(midnight - offset - margin).toISOString(),
    to: new Date(midnight - offset + 24 * 60 * 60_000 + margin).toISOString(),
  };
}

type SlotOptions = {
  date: string;
  timezone: string;
  periods: Period[];
  booked: Booked[];
  durationMinutes: number;
  intervalMinutes: number;
  bufferMinutes: number;
  now?: number;
};

export function buildSlots({
  date,
  timezone,
  periods,
  booked,
  durationMinutes,
  intervalMinutes,
  bufferMinutes,
  now = Date.now(),
}: SlotOptions): Slot[] {
  const busy = booked.map((item) => ({ start: Date.parse(item.start_at), end: Date.parse(item.end_at) }));
  const slots: Slot[] = [];

  for (const period of periods) {
    const opens = toMinutes(period.start_time);
    const closes = toMinutes(period.end_time);

    for (let cursor = opens; cursor + durationMinutes <= closes; cursor += intervalMinutes) {
      const start = zonedTimeToUtc(date, cursor, timezone);
      if (start === null || start <= now) continue;

      const endWithBuffer = start + (durationMinutes + bufferMinutes) * 60_000;
      if (busy.some((item) => start < item.end && endWithBuffer > item.start)) continue;

      slots.push({ value: new Date(start).toISOString(), label: formatTime(cursor) });
    }
  }

  // A day can have several periods, in any order.
  return slots.sort((a, b) => a.value.localeCompare(b.value));
}
