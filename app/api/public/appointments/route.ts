import { NextResponse } from "next/server";
import { todayIn } from "@/lib/booking/availability";
import { findFreeStaff } from "@/lib/booking/day-slots";
import { describeVisit, loadActiveStaff } from "@/lib/booking/staff";
import { isValidEmail, isValidPhone, MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { getManagePath } from "@/lib/booking/manage-link";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyCustomer } from "@/lib/notifications/customer";
import { sendOwnerChangeEmail } from "@/lib/notifications/email";
import { loadSettings } from "@/lib/notifications/settings";
import { getUpdatesLink } from "@/lib/notifications/whatsapp";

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
    const { slug, serviceId, customerName, customerPhone, customerEmail, startAt, endAt, staffId } = body ?? {};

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

    const staff = await loadActiveStaff(supabase, business.id);
    const wantedStaff = typeof staffId === "string" && staffId ? staffId : null;
    if (wantedStaff && !staff.some((member) => member.id === wantedStaff)) {
      return NextResponse.json({ error: "This person is not available. Choose someone else" }, { status: 400 });
    }

    const { data: conflict, error: conflictError } = staff.length ? { data: null, error: null } : await supabase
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

    // Without a preference, whoever is free. If someone else takes them first, try the next person.
    const timezone = business.timezone || "UTC";
    const candidates = wantedStaff ? [wantedStaff]
      : staff.length ? await findFreeStaff(supabase, business.id, timezone, todayIn(timezone, start.getTime()), start, { serviceId: normalizedServiceId || null })
        : [null];
    if (!candidates.length) return NextResponse.json({ error: "This time slot is no longer available" }, { status: 409 });
    const insertFor = (person: string | null) => supabase
      .from("appointments")
      .insert({
        business_id: business.id,
        staff_id: person,
        service_id: normalizedServiceId || null,
        customer_name: normalizedName,
        customer_phone: normalizedPhone || null,
        customer_email: normalizedEmail || null,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        status: "confirmed",
        source: "website",
      })
      .select("id, staff_id, start_at, end_at, status")
      .single();
    let { data: appointment, error } = await insertFor(candidates[0]);
    for (const person of candidates.slice(1)) {
      if (error?.code !== "23P01") break;
      ({ data: appointment, error } = await insertFor(person));
    }

    if (error || !appointment) {
      if (!error) throw new Error("Booking was not returned");
      if (error.code === "23P01" || /overlap|outside (business|working) hours|closed on this date|time is blocked|duration|future|booking window/i.test(error.message)) {
        return NextResponse.json({ error: "This appointment is not available for the selected time" }, { status: 409 });
      }
      if (/(service|staff member) is not available|business is not accepting/i.test(error.message)) {
        return NextResponse.json({ error: "This appointment is not available for the selected service or business" }, { status: 400 });
      }
      await reportFailure("Create booking", { code: error.code });
      return NextResponse.json({ error: "Unable to create appointment" }, { status: 400 });
    }

    const staffName = staff.find((member) => member.id === appointment.staff_id)?.name ?? null;
    const visit = describeVisit(serviceName, staffName);
    const [settings, { data: owner }] = await Promise.all([loadSettings(supabase, business.id), supabase.auth.admin.getUserById(business.owner_id)]);
    const [updatesUrl] = await Promise.all([
      settings.send_whatsapp ? getUpdatesLink(business, normalizedPhone) : null,
      sendOwnerChangeEmail({
        ownerEmail: owner.user?.email, businessName: business.name, customerName: normalizedName, customerPhone: normalizedPhone, customerEmail: normalizedEmail,
        serviceName: visit, change: "booked", startAt: appointment.start_at, timezone: business.timezone,
      }),
      notifyCustomer({ settings, business, appointment, customer: { name: normalizedName, phone: normalizedPhone, email: normalizedEmail }, serviceName: visit, status: "confirmed", request }),
    ]);

    return NextResponse.json({ appointment: { id: appointment.id, start_at: appointment.start_at, end_at: appointment.end_at, status: appointment.status }, staffName, managePath: getManagePath(appointment.id), updatesUrl }, { status: 201 });
  } catch (error) {
    // Anything that reaches here is our fault, not the customer's.
    await reportFailure("Create booking", { error });
    return NextResponse.json({ error: "Unable to create appointment" }, { status: 500 });
  }
}
