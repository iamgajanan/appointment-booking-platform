import { NextResponse } from "next/server";
import { getChangeBlock, type ChangeBlock } from "@/lib/booking/change-rules";
import { getManageUrl, readManageToken } from "@/lib/booking/manage-link";
import { loadManagedAppointment, resetReminder } from "@/lib/booking/managed-appointment";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const BLOCK_MESSAGES: Record<ChangeBlock, string> = {
  cancelled: "This appointment is already cancelled",
  completed: "This appointment is already completed",
  started: "This appointment has already started",
  "too-late": "It is too close to the appointment to change it online. Please contact the business",
};

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.manageBooking);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (action !== "cancel" && action !== "reschedule") return fail("Invalid request", 400);

  const newStart = action === "reschedule" ? new Date(String(body.startAt)) : null;
  if (newStart && Number.isNaN(newStart.getTime())) return fail("Choose a new time", 400);

  try {
    const appointmentId = readManageToken((await params).token);
    const supabase = createAdminClient();
    const managed = appointmentId ? await loadManagedAppointment(supabase, appointmentId) : null;
    if (!managed) return fail("Appointment not found", 404);

    const { appointment, business, timezone, serviceName } = managed;
    const block = getChangeBlock(appointment, managed.noticeHours);
    if (block) return fail(BLOCK_MESSAGES[block], 409);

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
        return fail("That time is not available. Please choose another", 409);
      }
      if (/not available|not accepting|duration does not match/i.test(error.message)) {
        return fail("This appointment can't be moved online. Please contact the business", 409);
      }
      await reportFailure("Change appointment by customer", { code: error.code });
      return fail("Unable to change the appointment", 500);
    }
    if (!updated) return fail("This appointment has just been changed. Reload the page to see it", 409);

    if (newStart) await resetReminder(supabase, updated);

    const change = newStart ? "rescheduled" : "cancelled";
    const [{ data: notifications }, { data: owner }] = await Promise.all([
      supabase.from("business_notification_settings").select("email_status_updates").eq("business_id", business.id).maybeSingle(),
      supabase.auth.admin.getUserById(business.owner_id),
    ]);
    const shared = { businessName: business.name, customerName: appointment.customer_name, serviceName, timezone, startAt: updated.start_at };
    await Promise.all([
      sendOwnerChangeEmail({ ...shared, ownerEmail: owner.user?.email, change, previousStartAt: appointment.start_at }),
      (notifications?.email_status_updates ?? true) &&
        sendAppointmentEmail({
          ...shared,
          customerEmail: appointment.customer_email,
          endAt: updated.end_at,
          status: change,
          manageUrl: getManageUrl(appointment.id, request),
        }),
    ]);

    return NextResponse.json({ appointment: { start_at: updated.start_at, end_at: updated.end_at, status: updated.status } });
  } catch (error) {
    await reportFailure("Change appointment by customer", { error });
    return fail("Unable to change the appointment", 500);
  }
}
