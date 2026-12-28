import { NextResponse } from "next/server";
import { isValidEmail, isValidPhone, MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { getManagePath, getManageUrl } from "@/lib/booking/manage-link";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendAppointmentEmail, sendOwnerChangeEmail } from "@/lib/notifications/email";
import { getUpdatesLink, sendAppointmentWhatsApp } from "@/lib/notifications/whatsapp";

function isValidDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export async function POST(request: Request) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.publicBooking);
  if (limited) return limited;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid booking request" }, { status: 400 });
  }

  try {
    const { slug, serviceId, customerName, customerPhone, customerEmail, startAt, endAt } = body ?? {};

    const normalizedName = typeof customerName === "string" ? customerName.trim() : "";
    const normalizedPhone = typeof customerPhone === "string" ? customerPhone.trim() : "";
    const normalizedEmail = typeof customerEmail === "string" ? customerEmail.trim().toLowerCase() : "";
    const normalizedSlug = typeof slug === "string" ? slug.trim() : "";
    const normalizedServiceId = typeof serviceId === "string" ? serviceId.trim() : "";

    if (
      !normalizedSlug ||
      !normalizedName ||
      normalizedName.length > MAX_NAME_LENGTH ||
      !isValidDate(startAt) ||
      !isValidDate(endAt)
    ) {
      return NextResponse.json({ error: "Invalid booking details" }, { status: 400 });
    }

    if (normalizedPhone && !isValidPhone(normalizedPhone)) {
      return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
    }

    if (normalizedEmail && !isValidEmail(normalizedEmail)) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }

    const start = new Date(startAt);
    const end = new Date(endAt);
    if (end <= start || start.getTime() <= Date.now()) {
      return NextResponse.json({ error: "The appointment must be scheduled in the future" }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: business, error: businessError } = await supabase
      .from("businesses")
      .select("id, name, timezone, owner_id, whatsapp_enabled, whatsapp_instance")
      .eq("slug", normalizedSlug)
      .maybeSingle();

    if (businessError) {
      await reportFailure("Load business for booking", { code: businessError.code });
      return NextResponse.json({ error: "Unable to create appointment" }, { status: 503 });
    }

    if (!business) {
      return NextResponse.json({ error: "Business not found" }, { status: 404 });
    }

    let serviceName: string | null = null;
    if (normalizedServiceId) {
      const { data: service, error: serviceError } = await supabase
        .from("services")
        .select("id, name")
        .eq("id", normalizedServiceId)
        .eq("business_id", business.id)
        .eq("is_active", true)
        .maybeSingle();

      if (serviceError || !service) {
        return NextResponse.json({ error: "Selected service is not available" }, { status: 400 });
      }
      serviceName = service.name;
    }

    const { data: conflict, error: conflictError } = await supabase
      .from("appointments")
      .select("id")
      .eq("business_id", business.id)
      .neq("status", "cancelled")
      .lt("start_at", end.toISOString())
      .gt("end_at", start.toISOString())
      .limit(1)
      .maybeSingle();

    if (conflictError) {
      await reportFailure("Check booking conflicts", { code: conflictError.code });
      return NextResponse.json({ error: "Unable to verify availability" }, { status: 503 });
    }

    if (conflict) {
      return NextResponse.json({ error: "This time slot is no longer available" }, { status: 409 });
    }

    const { data: appointment, error } = await supabase
      .from("appointments")
      .insert({
        business_id: business.id,
        service_id: normalizedServiceId || null,
        customer_name: normalizedName,
        customer_phone: normalizedPhone || null,
        customer_email: normalizedEmail || null,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        status: "confirmed",
        source: "website",
      })
      .select("id, start_at, end_at, status")
      .single();

    if (error) {
      if (error.code === "23P01" || /overlap|outside business hours|closed on this date|time is blocked|duration|future|booking window/i.test(error.message)) {
        return NextResponse.json({ error: "This appointment is not available for the selected time" }, { status: 409 });
      }
      if (/service is not available|business is not accepting/i.test(error.message)) {
        return NextResponse.json({ error: "This appointment is not available for the selected service or business" }, { status: 400 });
      }
      await reportFailure("Create booking", { code: error.code });
      return NextResponse.json({ error: "Unable to create appointment" }, { status: 400 });
    }

    const [{ data: notificationSettings }, { data: owner }] = await Promise.all([
      supabase.from("business_notification_settings").select("email_booking_confirmation").eq("business_id", business.id).maybeSingle(),
      supabase.auth.admin.getUserById(business.owner_id),
    ]);

    const shouldSendBookingConfirmation = notificationSettings?.email_booking_confirmation ?? true;

    const shared = {
      businessName: business.name,
      customerName: normalizedName,
      customerEmail: normalizedEmail,
      serviceName,
      startAt: start.toISOString(),
      timezone: business.timezone,
    };
    const [updatesUrl] = await Promise.all([
      getUpdatesLink(business, normalizedPhone),
      sendOwnerChangeEmail({ ...shared, ownerEmail: owner.user?.email, customerPhone: normalizedPhone, change: "booked" }),
      shouldSendBookingConfirmation && normalizedEmail &&
        sendAppointmentEmail({
          ...shared,
          endAt: end.toISOString(),
          status: "confirmed",
          manageUrl: getManageUrl(appointment.id, request),
        }),
      shouldSendBookingConfirmation && sendAppointmentWhatsApp({ ...shared, business, customerPhone: normalizedPhone, status: "confirmed", request }),
    ]);

    return NextResponse.json({ appointment, managePath: getManagePath(appointment.id), updatesUrl }, { status: 201 });
  } catch (error) {
    // Anything that reaches here is our fault, not the customer's.
    await reportFailure("Create booking", { error });
    return NextResponse.json({ error: "Unable to create appointment" }, { status: 500 });
  }
}
