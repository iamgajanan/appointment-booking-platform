import { NextResponse } from "next/server";
import { describeBookingProblem } from "@/lib/booking/owner-errors";
import { resetReminder } from "@/lib/booking/managed-appointment";
import { describeVisit, loadStaffName } from "@/lib/booking/staff";
import { isUuid } from "@/lib/uuid";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { notifyCustomer } from "@/lib/notifications/customer";
import { loadSettings } from "@/lib/notifications/settings";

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

  const { data: existingAppointment } = await supabase.from("appointments").select("id, status, staff_id, start_at, end_at").eq("id", appointmentId).eq("business_id", id).maybeSingle();
  if (!existingAppointment) return NextResponse.json({ error: "Appointment not found" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const status = body.status === undefined ? undefined : String(body.status);
  const startAt = body.start_at === undefined ? undefined : String(body.start_at);
  const endAt = body.end_at === undefined ? undefined : String(body.end_at);
  const override = body.override === true;
  const staffId: string = body.staff_id === undefined ? existingAppointment.staff_id : String(body.staff_id);
  const changesStaff = staffId !== existingAppointment.staff_id;
  const isRescheduling = startAt !== undefined || endAt !== undefined || changesStaff;

  if (status !== undefined && !allowedStatuses.has(status)) return NextResponse.json({ error: "Invalid appointment status" }, { status: 400 });
  if ((startAt && !endAt) || (!startAt && endAt)) return NextResponse.json({ error: "Both start_at and end_at are required" }, { status: 400 });
  if (isRescheduling && !reschedulableStatuses.has(existingAppointment.status)) return NextResponse.json({ error: "Only pending or confirmed appointments can be rescheduled" }, { status: 409 });

  if (changesStaff && !isUuid(staffId)) return NextResponse.json({ error: "Choose who the appointment is with" }, { status: 400 });

  if (startAt && endAt) {
    if (!isValidDate(startAt) || !isValidDate(endAt)) return NextResponse.json({ error: "Start and end times must be valid dates" }, { status: 400 });
    const startTimestamp = new Date(startAt).getTime();
    const endTimestamp = new Date(endAt).getTime();
    if (startTimestamp >= endTimestamp) return NextResponse.json({ error: "End time must be after start time" }, { status: 400 });
    if (startTimestamp <= Date.now() && !override) return NextResponse.json({ error: "Appointments must be scheduled in the future", canOverride: true }, { status: 400 });

    const { data: nearby } = await supabase.from("appointments").select("id, staff_id").eq("business_id", id).neq("id", appointmentId).neq("status", "cancelled").lt("start_at", new Date(endTimestamp).toISOString()).gt("end_at", new Date(startTimestamp).toISOString());
    // A booking with nobody named could be with anyone.
    if (nearby?.some((item) => !staffId || !item.staff_id || item.staff_id === staffId)) return NextResponse.json({ error: "This time overlaps another appointment" }, { status: 409 });
  }

  const updates: Record<string, string | boolean | null> = {};
  if (status !== undefined) updates.status = status;
  if (startAt && endAt) {
    updates.start_at = new Date(startAt).toISOString();
    updates.end_at = new Date(endAt).toISOString();
    updates.overrides_rules = override;
  }
  if (changesStaff) {
    updates.staff_id = staffId;
    updates.overrides_rules = override;
  }
  // The owner has settled it with the customer, so nothing is waiting for an answer.
  if (isRescheduling) Object.assign(updates, { awaiting_reply: false, expected_at: null, moved_from: null });
  if (status === "completed") Object.assign(updates, { no_show: false });
  if (!Object.keys(updates).length) return NextResponse.json({ error: "No changes provided" }, { status: 400 });

  const { data: appointment, error } = await supabase.from("appointments").update(updates).eq("id", appointmentId).eq("business_id", id).select("id, customer_name, customer_phone, customer_email, reason, start_at, end_at, service_id, staff_id, status").single();
  if (error) return NextResponse.json(describeBookingProblem(error.message, "Unable to update appointment"), { status: 400 });

  if (appointment.start_at !== existingAppointment.start_at) await resetReminder(createAdminClient(), { id: appointment.id, business_id: id, start_at: appointment.start_at });

  let serviceName: string | null = appointment.reason;
  if (appointment.service_id) {
    const { data: service } = await supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle();
    serviceName = service?.name ?? serviceName;
  }

  if (status !== undefined || isRescheduling) {
    await notifyCustomer({
      settings: await loadSettings(supabase, id), business, appointment, serviceName: describeVisit(serviceName, await loadStaffName(supabase, appointment.staff_id)), request,
      customer: { name: appointment.customer_name, phone: appointment.customer_phone, email: appointment.customer_email },
      status: status !== undefined || !isRescheduling ? appointment.status : appointment.start_at === existingAppointment.start_at ? "updated" : "rescheduled",
    });
  }

  return NextResponse.json({ appointment });
}
