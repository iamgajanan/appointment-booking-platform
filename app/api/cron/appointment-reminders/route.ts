import { NextResponse } from "next/server";
import { getManageUrl } from "@/lib/booking/manage-link";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { sendAppointmentEmail } from "@/lib/notifications/email";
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
    .select("id, business_id, service_id, customer_name, customer_email, start_at, end_at, status, created_at")
    .in("status", ["pending", "confirmed"])
    .not("customer_email", "is", null)
    .gte("start_at", now.toISOString())
    .lte("start_at", until.toISOString())
    .order("start_at");

  if (error) {
    await reportFailure("Load appointments for reminders", { code: error.code });
    return NextResponse.json({ error: "Unable to load appointments" }, { status: 500 });
  }

  let sent = 0;
  let skipped = 0;
  let disabled = 0;

  const businessIds = [...new Set((appointments ?? []).map((appointment) => appointment.business_id))];
  const { data: allSettings, error: settingsError } = businessIds.length
    ? await supabase.from("business_notification_settings").select("business_id, email_reminders, reminder_hours").in("business_id", businessIds)
    : { data: [], error: null };
  if (settingsError) {
    await reportFailure("Load reminder settings", { code: settingsError.code });
    return NextResponse.json({ error: "Unable to load reminder settings" }, { status: 500 });
  }
  const settingsByBusiness = new Map((allSettings ?? []).map((settings) => [settings.business_id, settings]));

  for (const appointment of appointments ?? []) {
    const settings = settingsByBusiness.get(appointment.business_id);
    const remindersEnabled = settings?.email_reminders ?? true;
    const reminderHours = settings?.reminder_hours ?? 24;

    if (!remindersEnabled) {
      disabled += 1;
      continue;
    }

    const reminderDueAt = new Date(new Date(appointment.start_at).getTime() - reminderHours * 60 * 60 * 1000);
    // The scheduler can run many hours late, so an overdue reminder is still sent while the
    // appointment is ahead. Someone who booked after it was due just got a confirmation instead.
    if (reminderDueAt > now || new Date(appointment.created_at) > reminderDueAt) {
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

    const [{ data: business }, { data: service }] = await Promise.all([
      supabase.from("businesses").select("name, timezone").eq("id", appointment.business_id).maybeSingle(),
      supabase.from("services").select("name").eq("id", appointment.service_id).maybeSingle(),
    ]);

    if (!business) {
      await supabase.from("notification_logs").delete().eq("id", claim.id);
      skipped += 1;
      continue;
    }

    const result = await sendAppointmentEmail({
      customerName: appointment.customer_name,
      customerEmail: appointment.customer_email,
      businessName: business.name,
      serviceName: service?.name,
      startAt: appointment.start_at,
      endAt: appointment.end_at,
      status: "reminder",
      timezone: business.timezone,
      manageUrl: getManageUrl(appointment.id, request),
    });

    if (result.sent) {
      sent += 1;
    } else {
      await supabase.from("notification_logs").delete().eq("id", claim.id);
      skipped += 1;
    }
  }

  return NextResponse.json({ success: true, sent, skipped, disabled, checked: appointments?.length ?? 0 });
}
