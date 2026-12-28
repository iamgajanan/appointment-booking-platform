import { NextResponse } from "next/server";
import { describeBookingProblem } from "@/lib/booking/owner-errors";
import { getManageUrl } from "@/lib/booking/manage-link";
import { resetReminder } from "@/lib/booking/managed-appointment";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sendAppointmentEmail } from "@/lib/notifications/email";
import { sendAppointmentWhatsApp } from "@/lib/notifications/whatsapp";

const allowedStatuses = new Set(["pending", "confirmed", "cancelled", "completed"]);
const reschedulableStatuses = new Set(["pending", "confirmed"]);

function isValidDate(value: string) {
  return !Number.isNaN(new Date(value).getTime());
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; appointmentId: string }> },
) {
  const { id, appointmentId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase.from("businesses").select("id, name, timezone, whatsapp_enabled, whatsapp_instance").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const { data: existingAppointment } = await supabase.from("appointments").select("id, status, start_at, end_at").eq("id", appointmentId).eq("business_id", id).maybeSingle();
  if (!existingAppointment) return NextResponse.json({ error: "Appointment not found" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const status = body.status === undefined ? undefined : String(body.status);
  const startAt = body.start_at === undefined ? undefined : String(body.start_at);
  const endAt = body.end_at === undefined ? undefined : String(body.end_at);
  const override = body.override === true;
  const isRescheduling = startAt !== undefined || endAt !== undefined;

  if (status !== undefined && !allowedStatuses.has(status)) return NextResponse.json({ error: "Invalid appointment status" }, { status: 400 });
  if ((startAt && !endAt) || (!startAt && endAt)) return NextResponse.json({ error: "Both start_at and end_at are required" }, { status: 400 });
  if (isRescheduling && !reschedulableStatuses.has(existingAppointment.status)) return NextResponse.json({ error: "Only pending or confirmed appointments can be rescheduled" }, { status: 409 });

  if (startAt && endAt) {
    if (!isValidDate(startAt) || !isValidDate(endAt)) return NextResponse.json({ error: "Start and end times must be valid dates" }, { status: 400 });
    const startTimestamp = new Date(startAt).getTime();
    const endTimestamp = new Date(endAt).getTime();
    if (startTimestamp >= endTimestamp) return NextResponse.json({ error: "End time must be after start time" }, { status: 400 });
    if (startTimestamp <= Date.now() && !override) return NextResponse.json({ error: "Appointments must be scheduled in the future", canOverride: true }, { status: 400 });

    const { data: conflict } = await supabase.from("appointments").select("id").eq("business_id", id).neq("id", appointmentId).neq("status", "cancelled").lt("start_at", new Date(endTimestamp).toISOString()).gt("end_at", new Date(startTimestamp).toISOString()).limit(1).maybeSingle();
    if (conflict) return NextResponse.json({ error: "This time overlaps another appointment" }, { status: 409 });
  }

  const updates: Record<string, string | boolean> = {};
  if (status !== undefined) updates.status = status;
  if (startAt && endAt) {
    updates.start_at = new Date(startAt).toISOString();
    updates.end_at = new Date(endAt).toISOString();
    updates.overrides_rules = override;
  }
  if (!Object.keys(updates).length) return NextResponse.json({ error: "No changes provided" }, { status: 400 });

  const { data: appointment, error } = await supabase.from("appointments").update(updates).eq("id", appointmentId).eq("business_id", id).select("id, customer_name, customer_phone, customer_email, reason, start_at, end_at, service_id, status").single();
  if (error) return NextResponse.json(describeBookingProblem(error.message, "Unable to update appointment"), { status: 400 });

  if (isRescheduling) await resetReminder(createAdminClient(), { id: appointment.id, business_id: id, start_at: appointment.start_at });

  let serviceName: string | null = appointment.reason;
  if (appointment.service_id) {
    const { data: service } = await supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle();
    serviceName = service?.name ?? serviceName;
  }

  if (status !== undefined || isRescheduling) {
    const { data: notificationSettings } = await supabase.from("business_notification_settings").select("email_status_updates").eq("business_id", id).maybeSingle();
    if (notificationSettings?.email_status_updates ?? true) {
      const details = { customerName: appointment.customer_name, serviceName, startAt: appointment.start_at, status: isRescheduling && status === undefined ? "rescheduled" : appointment.status };
      await Promise.all([
        sendAppointmentEmail({ ...details, customerEmail: appointment.customer_email, businessName: business.name, endAt: appointment.end_at, timezone: business.timezone, manageUrl: getManageUrl(appointmentId, request) }),
        sendAppointmentWhatsApp({ ...details, business, customerPhone: appointment.customer_phone, request }),
      ]);
    }
  }

  return NextResponse.json({ appointment });
}
