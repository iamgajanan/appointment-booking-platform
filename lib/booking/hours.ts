export type Period = { startTime: string; endTime: string };

/** The same, as stored. */
export type DbPeriod = { start_time: string; end_time: string };

export const MAX_PERIODS_PER_DAY = 6;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Returns what is wrong with one day's periods, or null when they are fine. */
export function findPeriodProblem(periods: Period[]): string | null {
  if (periods.length > MAX_PERIODS_PER_DAY) return `use at most ${MAX_PERIODS_PER_DAY} time periods`;
  if (!periods.every(({ startTime, endTime }) => TIME_PATTERN.test(startTime) && TIME_PATTERN.test(endTime))) {
    return "enter valid start and end times";
  }
  if (periods.some(({ startTime, endTime }) => startTime >= endTime)) return "each period must end after it starts";

  const sorted = [...periods].sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (sorted.some((period, index) => index > 0 && period.startTime < sorted[index - 1].endTime)) {
    return "time periods must not overlap";
  }
  return null;
}

/** Splits the longest period to make room for a one-hour break, at 13:00 when that fits. */
export function addBreak(periods: Period[]): Period[] {
  const length = (period: Period) => toMinutes(period.endTime) - toMinutes(period.startTime);
  const longest = periods.reduce((best, period) => (length(period) > length(best) ? period : best), periods[0]);
  if (!longest || !(length(longest) > 60)) return periods;

  const start = toMinutes(longest.startTime);
  const end = toMinutes(longest.endTime);
  const lunch = 13 * 60;
  const breakStart = start < lunch && lunch + 60 < end ? lunch : Math.floor((start + end) / 2) - 30;

  return periods.flatMap((period) =>
    period === longest
      ? [
          { startTime: period.startTime, endTime: toTime(breakStart) },
          { startTime: toTime(breakStart + 60), endTime: period.endTime },
        ]
      : [period],
  );
}

export type HourInput = Period & { dayOfWeek: number };
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function isHourInput(value: unknown): value is HourInput {
  const hour = value as HourInput | null;
  return (
    typeof hour === "object" &&
    hour !== null &&
    Number.isInteger(hour.dayOfWeek) &&
    hour.dayOfWeek in DAY_NAMES &&
    typeof hour.startTime === "string" &&
    typeof hour.endTime === "string"
  );
}

/** Checks a week of hours sent by the dashboard. */
export function parseHours(value: unknown): { hours: HourInput[] } | { error: string } {
  if (!Array.isArray(value) || !value.every(isHourInput)) return { error: "hours must be a list of days with start and end times" };
  for (const [dayOfWeek, dayName] of DAY_NAMES.entries()) {
    const problem = findPeriodProblem(value.filter((hour) => hour.dayOfWeek === dayOfWeek));
    if (problem) return { error: `${dayName}: ${problem}.` };
  }
  return { hours: value };
}

/** The parts of the opening hours when someone also works. */
export function overlapPeriods(open: DbPeriod[], own: DbPeriod[]): DbPeriod[] {
  return open.flatMap((a) => own.flatMap((b) => {
    const start_time = a.start_time > b.start_time ? a.start_time : b.start_time;
    const end_time = a.end_time < b.end_time ? a.end_time : b.end_time;
    return start_time < end_time ? [{ start_time, end_time }] : [];
  }));
}
