export type ChangeBlock = "cancelled" | "completed" | "started" | "too-late";

/** Why a customer can no longer change an appointment, or null when they can. */
export function getChangeBlock(
  appointment: { status: string; start_at: string },
  noticeHours: number,
  now = Date.now(),
): ChangeBlock | null {
  if (appointment.status === "cancelled") return "cancelled";
  if (appointment.status === "completed") return "completed";
  const start = Date.parse(appointment.start_at);
  if (start <= now) return "started";
  return start - now < noticeHours * 3_600_000 ? "too-late" : null;
}

export function formatAppointmentTime(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: timezone }).format(new Date(value));
}
