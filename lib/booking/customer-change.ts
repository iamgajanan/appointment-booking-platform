import { getChangeBlock, type ChangeBlock } from "@/lib/booking/change-rules";
import { getManageUrl } from "@/lib/booking/manage-link";
import { type loadManagedAppointment, resetReminder } from "@/lib/booking/managed-appointment";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";
import { sendAppointmentWhatsApp } from "@/lib/notifications/whatsapp";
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
  const [{ data: notifications }, { data: owner }] = await Promise.all([
    supabase.from("business_notification_settings").select("email_status_updates").eq("business_id", business.id).maybeSingle(),
    supabase.auth.admin.getUserById(business.owner_id),
  ]);
  const shared = { businessName: business.name, customerName: appointment.customer_name, serviceName, timezone, startAt: updated.start_at };
  const tellCustomer = notifications?.email_status_updates ?? true;
  await Promise.all([
    sendOwnerChangeEmail({ ...shared, ownerEmail: owner.user?.email, change, via, previousStartAt: appointment.start_at }),
    tellCustomer &&
      sendAppointmentEmail({
        ...shared,
        customerEmail: appointment.customer_email,
        endAt: updated.end_at,
        status: change,
        manageUrl: getManageUrl(appointment.id, request),
      }),
    // On WhatsApp the assistant has just answered them in the chat.
    tellCustomer && via === "website" && sendAppointmentWhatsApp({ ...shared, business, customerPhone: appointment.customer_phone, status: change, request }),
  ]);
  return { appointment: { start_at: updated.start_at, end_at: updated.end_at, status: updated.status } };
}
