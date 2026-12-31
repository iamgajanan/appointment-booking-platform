import { NextResponse } from "next/server";
import { changeForCustomer } from "@/lib/booking/customer-change";
import { readManageToken } from "@/lib/booking/manage-link";
import { agreeToNewTime, loadManagedAppointment } from "@/lib/booking/managed-appointment";
import { reportFailure } from "@/lib/monitoring/report-failure";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = await enforceRateLimit(request, RATE_LIMITS.manageBooking);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (action !== "cancel" && action !== "reschedule" && action !== "agree") return fail("Invalid request", 400);

  const newStart = action === "reschedule" ? new Date(String(body.startAt)) : null;
  if (newStart && Number.isNaN(newStart.getTime())) return fail("Choose a new time", 400);

  try {
    const appointmentId = readManageToken((await params).token);
    const supabase = createAdminClient();
    const managed = appointmentId ? await loadManagedAppointment(supabase, appointmentId) : null;
    if (!managed) return fail("Appointment not found", 404);

    if (action === "agree") return (await agreeToNewTime(supabase, managed.appointment.id)) ? NextResponse.json({ appointment: { start_at: managed.appointment.start_at, status: managed.appointment.status }, serviceName: managed.serviceName }) : fail("This appointment has just been changed. Reload the page to see it", 409);

    const result = await changeForCustomer({ supabase, managed, newStart, via: "website", request });
    return "error" in result ? fail(result.error, result.status) : NextResponse.json(result);
  } catch (error) {
    await reportFailure("Change appointment by customer", { error });
    return fail("Unable to change the appointment", 500);
  }
}
