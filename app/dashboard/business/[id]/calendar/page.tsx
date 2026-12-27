import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import CalendarClient from "./calendar-client";

export default async function CalendarPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const appointments = (await loadAppointments(supabase, id)).reverse();
  return <CalendarClient business={{ id: business.id, name: business.name, timezone: business.timezone }} initialAppointments={appointments} />;
}
