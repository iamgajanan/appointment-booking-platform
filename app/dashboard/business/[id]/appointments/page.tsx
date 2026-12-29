import { loadActiveStaff } from "@/lib/booking/staff";
import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import AppointmentsClient from "./appointments-client";

export default async function AppointmentsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ show?: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const [appointments, staff] = await Promise.all([loadAppointments(supabase, id), loadActiveStaff(supabase, id)]);
  const { show } = await searchParams;
  // Rendered for each request. The browser uses the same moment, so both sort appointments alike.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return <AppointmentsClient business={{ id: business.id, timezone: business.timezone || "UTC" }} staff={staff} initialAppointments={appointments} initialFilter={show === "past" ? "past" : "upcoming"} now={now} />;
}
