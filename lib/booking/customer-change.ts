import { getChangeBlock, type ChangeBlock } from "@/lib/booking/change-rules";
import { type loadManagedAppointment, resetReminder } from "@/lib/booking/managed-appointment";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { notifyCustomer } from "@/lib/notifications/customer";
import { sendOwnerChangeEmail } from "@/lib/notifications/email";
import { loadSettings } from "@/lib/notifications/settings";
import type { createAdminClient } from "@/lib/supabase/admin";

const BLOCK_MESSAGES: Record<ChangeBlock, string> = {
  cancelled: "This appointment is already cancelled",
  completed: "This appointment is already completed",
  started: "This appointment has already started",
  "too-late": "It is too close to the appointment to change it online. Please contact the business",
};

type Change = {
  supabase: ReturnType<typeof createAdminClient>;
  managed: NonNullable<Awaited<ReturnType<typeof loadManagedAppointment>>>;
  /** Null cancels the appointment. */
  newStart: Date | null;
  via: "website" | "whatsapp";
  request: Request;
};
type Changed = { start_at: string; end_at: string; status: string };

/** Moves or cancels an appointment for its customer, under the business's rules, and tells both sides. */
export async function changeForCustomer({ supabase, managed, newStart, via, request }: Change): Promise<{ appointment: Changed } | { error: string; status: number }> {
  const { appointment, business, timezone, serviceName } = managed;
  const block = getChangeBlock(appointment, managed.noticeHours);
  if (block) return { error: BLOCK_MESSAGES[block], status: 409 };

  const changes = newStart
    ? { start_at: newStart.toISOString(), end_at: new Date(newStart.getTime() + managed.durationMinutes * 60_000).toISOString() }
    : { status: "cancelled" };

  // Matching the old time and status stops two tabs, or the business, changing it at the same moment.
  const { data: updated, error } = await supabase
    .from("appointments")
    .update(changes)
    .eq("id", appointment.id)
    .eq("status", appointment.status)
    .eq("start_at", appointment.start_at)
    .select("id, business_id, start_at, end_at, status")
    .maybeSingle();

  if (error) {
    if (error.code === "23P01" || /outside business hours|closed on this date|time is blocked|in the future|booking window|cross local/i.test(error.message)) {
      return { error: "That time is not available. Please choose another", status: 409 };
    }
    if (/not available|not accepting|duration does not match/i.test(error.message)) {
      return { error: "This appointment can't be moved online. Please contact the business", status: 409 };
    }
    await reportFailure("Change appointment by customer", { code: error.code });
    return { error: "Unable to change the appointment", status: 500 };
  }
  if (!updated) return { error: "This appointment has just been changed. Reload the page to see it", status: 409 };

  if (newStart) await resetReminder(supabase, updated);

  const change = newStart ? "rescheduled" : "cancelled";
  const [settings, { data: owner }] = await Promise.all([loadSettings(supabase, business.id), supabase.auth.admin.getUserById(business.owner_id)]);
  await Promise.all([
    sendOwnerChangeEmail({ ownerEmail: owner.user?.email, businessName: business.name, customerName: appointment.customer_name, serviceName, timezone, change, via, startAt: updated.start_at, previousStartAt: appointment.start_at }),
    notifyCustomer({
      settings, business: { ...business, timezone }, appointment: updated, serviceName, status: change, request, answeredInChat: via === "whatsapp",
      customer: { name: appointment.customer_name, phone: appointment.customer_phone, email: appointment.customer_email },
    }),
  ]);
  return { appointment: { start_at: updated.start_at, end_at: updated.end_at, status: updated.status } };
}
