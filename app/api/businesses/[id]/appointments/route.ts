import { NextResponse } from "next/server";
import { isValidEmail, isValidPhone, MAX_NAME_LENGTH } from "@/lib/booking/customer";
import { getManageUrl } from "@/lib/booking/manage-link";
import { describeBookingProblem } from "@/lib/booking/owner-errors";
import { sendAppointmentEmail } from "@/lib/notifications/email";
import { sendAppointmentWhatsApp } from "@/lib/notifications/whatsapp";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_STATUSES = new Set(["pending", "confirmed", "cancelled", "completed"]);
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: business } = await supabase
    .from("businesses")
    .select("id")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!business) {
    return NextResponse.json({ error: "Business not found" }, { status: 404 });
  }

  const searchParams = new URL(request.url).searchParams;
  const customer = searchParams.get("customer")?.trim();
  const email = searchParams.get("email")?.trim();
  const phone = searchParams.get("phone")?.trim();
  const serviceId = searchParams.get("serviceId")?.trim();
  const status = searchParams.get("status")?.trim();
  const from = searchParams.get("from")?.trim();
  const to = searchParams.get("to")?.trim();
  const parsedLimit = Number(searchParams.get("limit") ?? 50);
  const limit = Math.min(Math.max(Number.isFinite(parsedLimit) ? Math.trunc(parsedLimit) : 50, 1), 100);

  if (status && !ALLOWED_STATUSES.has(status)) {
    return NextResponse.json({ error: "Invalid appointment status" }, { status: 400 });
  }

  for (const dateValue of [from, to]) {
    if (dateValue && (!ISO_DATE_PATTERN.test(dateValue) || Number.isNaN(Date.parse(dateValue)))) {
      return NextResponse.json({ error: "Invalid date filter" }, { status: 400 });
    }
  }

  if (from && to && new Date(from).getTime() > new Date(to).getTime()) {
    return NextResponse.json({ error: "The from date must be before the to date" }, { status: 400 });
  }

  let query = supabase
    .from("appointments")
    .select("id, customer_name, customer_phone, customer_email, start_at, end_at, status, service_id, created_at")
    .eq("business_id", id)
    .order("start_at", { ascending: false })
    .limit(limit);

  if (customer) query = query.ilike("customer_name", `%${customer}%`);
  if (email) query = query.ilike("customer_email", `%${email}%`);
  if (phone) query = query.ilike("customer_phone", `%${phone}%`);
  if (serviceId) query = query.eq("service_id", serviceId);
  if (status) query = query.eq("status", status);
  if (from) query = query.gte("start_at", from);
  if (to) query = query.lte("start_at", to);

  const { data: appointments, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Unable to load appointments" }, { status: 500 });
  }

  return NextResponse.json({ appointments: appointments ?? [] });
}

/** Adds a walk-in or phone booking. The owner may insist on a time the usual rules refuse, but never on an overlap. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: business } = await supabase.from("businesses").select("id, name, timezone, whatsapp_enabled, whatsapp_instance").eq("id", id).eq("owner_id", user.id).maybeSingle();
  if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const customerName = String(body?.customerName ?? "").trim();
  const customerPhone = String(body?.customerPhone ?? "").trim();
  const customerEmail = String(body?.customerEmail ?? "").trim().toLowerCase();
  const serviceId = String(body?.serviceId ?? "") || null;
  const start = Date.parse(String(body?.startAt ?? ""));
  if (!customerName || customerName.length > MAX_NAME_LENGTH) return NextResponse.json({ error: "Enter the customer's name" }, { status: 400 });
  if (customerPhone && !isValidPhone(customerPhone)) return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
  if (customerEmail && !isValidEmail(customerEmail)) return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
  if (Number.isNaN(start)) return NextResponse.json({ error: "Choose a valid date and time" }, { status: 400 });

  const [service, settings, notifications] = await Promise.all([
    serviceId ? supabase.from("services").select("name, duration_minutes").eq("id", serviceId).eq("business_id", id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    supabase.from("business_booking_settings").select("appointment_duration_minutes").eq("business_id", id).maybeSingle(),
    supabase.from("business_notification_settings").select("email_booking_confirmation").eq("business_id", id).maybeSingle(),
  ]);
  if (service.error || settings.error) return NextResponse.json({ error: "Unable to add the appointment" }, { status: 503 });
  if (serviceId && !service.data) return NextResponse.json({ error: "Service not found" }, { status: 404 });

  const minutes = service.data?.duration_minutes ?? settings.data?.appointment_duration_minutes ?? 30;
  const { data: appointment, error } = await supabase
    .from("appointments")
    .insert({
      business_id: id,
      service_id: serviceId,
      customer_name: customerName,
      customer_phone: customerPhone || null,
      customer_email: customerEmail || null,
      start_at: new Date(start).toISOString(),
      end_at: new Date(start + minutes * 60_000).toISOString(),
      status: "confirmed",
      source: "dashboard",
      overrides_rules: body?.override === true,
    })
    .select("id, start_at, end_at")
    .single();
  if (error) return NextResponse.json(describeBookingProblem(error.message, "Unable to add the appointment"), { status: 409 });

  // No confirmation for a visit that has already started.
  const tellCustomer = start > Date.now() && (notifications.data?.email_booking_confirmation ?? true);
  const details = { customerName, serviceName: service.data?.name ?? null, startAt: appointment.start_at, status: "confirmed" };
  const [email, whatsApp] = await Promise.all([
    tellCustomer && customerEmail
      ? sendAppointmentEmail({ ...details, customerEmail, businessName: business.name, endAt: appointment.end_at, timezone: business.timezone, manageUrl: getManageUrl(appointment.id, request) })
      : null,
    tellCustomer ? sendAppointmentWhatsApp({ ...details, business, customerPhone, request }) : null,
  ]);
  return NextResponse.json({ appointment, emailSent: email?.sent ?? false, whatsAppSent: whatsApp?.sent ?? false }, { status: 201 });
}
