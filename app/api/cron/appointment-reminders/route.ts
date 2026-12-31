import { NextResponse } from "next/server";
import { getManageUrl } from "@/lib/booking/manage-link";
import { describeVisit, loadStaffName } from "@/lib/booking/staff";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAppointmentEmail } from "@/lib/notifications/email";
import { isHourReminderDue, sendHourReminder } from "@/lib/notifications/hour-reminder";
import { DEFAULT_SETTINGS, type NotificationSettings, SETTINGS_COLUMNS } from "@/lib/notifications/settings";
import { findWhatsAppTarget, sendAppointmentWhatsApp } from "@/lib/notifications/whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Two schedulers call this route. GitHub Actions sends CRON_SECRET. The database job sends a
 * secret it generated itself, so only the database can check it.
 */
async function isAuthorized(request: Request, supabase: AdminClient) {
  const authorization = request.headers.get("authorization") ?? "";
  const expected = process.env.CRON_SECRET;
  if (expected && authorization === `Bearer ${expected}`) return true;

  const candidate = /^Bearer ([0-9a-f]{64})$/.exec(authorization)?.[1];
  if (!candidate) return false;
  const { data, error } = await supabase.rpc("is_valid_reminder_secret", { candidate });
  if (error) await reportFailure("Check reminder secret", { code: error.code });
  return data === true;
}

export async function GET(request: Request) {
  const supabase = createAdminClient();
  if (!(await isAuthorized(request, supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const maximumReminderHours = 72;
  const until = new Date(now.getTime() + maximumReminderHours * 60 * 60 * 1000);
  const { data: appointments, error } = await supabase
    .from("appointments")
    .select("id, business_id, service_id, staff_id, customer_name, customer_phone, customer_email, reason, start_at, end_at, status, created_at, expected_at")
    .in("status", ["pending", "confirmed"])
    .gte("start_at", now.toISOString())
    .lte("start_at", until.toISOString())
    .order("start_at");

  if (error) {
    await reportFailure("Load appointments for reminders", { code: error.code });
    return NextResponse.json({ error: "Unable to load appointments" }, { status: 500 });
  }

  let sent = 0;
  let hourReminders = 0;
  let skipped = 0;
  let disabled = 0;

  const businessIds = [...new Set((appointments ?? []).map((appointment) => appointment.business_id))];
  const [{ data: allSettings, error: settingsError }, { data: businesses, error: businessError }] = businessIds.length
    ? await Promise.all([
        supabase.from("business_notification_settings").select(`business_id, ${SETTINGS_COLUMNS}`).in("business_id", businessIds).returns<(NotificationSettings & { business_id: string })[]>(),
        supabase.from("businesses").select("id, name, timezone, whatsapp_enabled, whatsapp_instance").in("id", businessIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  if (settingsError || businessError) {
    await reportFailure("Load reminder settings", { code: (settingsError ?? businessError)?.code });
    return NextResponse.json({ error: "Unable to load reminder settings" }, { status: 500 });
  }
  const settingsByBusiness = new Map((allSettings ?? []).map((settings) => [settings.business_id, settings]));
  const businessById = new Map((businesses ?? []).map((business) => [business.id, business]));

  for (const appointment of appointments ?? []) {
    const settings: NotificationSettings = settingsByBusiness.get(appointment.business_id) ?? DEFAULT_SETTINGS;
    const business = businessById.get(appointment.business_id);
    const hourReminder = settings.hour_reminder;
    if (business && hourReminder && isHourReminderDue(appointment, now.getTime())) {
      const { data: service } = appointment.service_id
        ? await supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle()
        : { data: null };
      if (await sendHourReminder(supabase, settings, business, appointment, describeVisit(service?.name ?? appointment.reason, await loadStaffName(supabase, appointment.staff_id)))) hourReminders += 1;
    }

    const remindersEnabled = settings.email_reminders;
    const reminderHours = settings.reminder_hours;

    if (!remindersEnabled) {
      disabled += 1;
      continue;
    }

    // One WhatsApp reminder is enough. The one an hour before is it, unless the business turned that off.
    const phone = hourReminder || !settings.send_whatsapp ? null : appointment.customer_phone;
    const customerEmail = settings.send_email ? appointment.customer_email : null;
    const reminderDueAt = new Date(new Date(appointment.start_at).getTime() - reminderHours * 60 * 60 * 1000);
    // The scheduler can run many hours late, so an overdue reminder is still sent while the
    // appointment is ahead. Someone who booked after it was due just got a confirmation instead.
    if (reminderDueAt > now || new Date(appointment.created_at) > reminderDueAt) {
      skipped += 1;
      continue;
    }
    if (!business || (!customerEmail && !(await findWhatsAppTarget(business, phone)))) {
      skipped += 1;
      continue;
    }

    // The claim below is per reminder time, so also check for a reminder sent under an earlier setting.
    const { data: earlierReminder, error: earlierReminderError } = await supabase
      .from("notification_logs")
      .select("id")
      .eq("appointment_id", appointment.id)
      .ilike("notification_type", "%_hour_reminder")
      .limit(1)
      .maybeSingle();

    if (earlierReminderError || earlierReminder) {
      skipped += 1;
      continue;
    }

    const notificationType = `${reminderHours}_hour_reminder`;
    const { data: claim, error: claimError } = await supabase
      .from("notification_logs")
      .insert({ appointment_id: appointment.id, notification_type: notificationType })
      .select("id")
      .maybeSingle();

    if (claimError || !claim) {
      skipped += 1;
      continue;
    }

    const { data: service } = appointment.service_id
      ? await supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle()
      : { data: null };
    const details = { customerName: appointment.customer_name, serviceName: describeVisit(service?.name ?? appointment.reason, await loadStaffName(supabase, appointment.staff_id)), startAt: appointment.start_at, status: "reminder" };
    const [email, whatsApp] = await Promise.all([
      customerEmail
        ? sendAppointmentEmail({ ...details, customerEmail, businessName: business.name, endAt: appointment.end_at, timezone: business.timezone, manageUrl: getManageUrl(appointment.id, request) })
        : null,
      sendAppointmentWhatsApp({ ...details, business, customerPhone: phone }),
    ]);

    // One message that arrived is enough: trying again would repeat it. So is a number without WhatsApp.
    if (email?.sent || whatsApp.sent) {
      sent += 1;
    } else if (!email && !whatsApp.retry) {
      skipped += 1;
    } else {
      await supabase.from("notification_logs").delete().eq("id", claim.id);
      skipped += 1;
    }
  }

  return NextResponse.json({ success: true, sent, hourReminders, skipped, disabled, checked: appointments?.length ?? 0 });
}
