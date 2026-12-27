/** Dates and times as the business sees them, whatever timezone the browser is in. */
function format(value: string, timeZone: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone }).format(new Date(value));
}

export const formatTime = (value: string, timeZone: string) => format(value, timeZone, { hour: "numeric", minute: "2-digit" });
export const formatDate = (value: string, timeZone: string) => format(value, timeZone, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const formatDateTime = (value: string, timeZone: string) => `${formatDate(value, timeZone)}, ${formatTime(value, timeZone)}`;
