import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
export type OwnerAppointment = {
  id: string;
  service_id: string | null;
  staff_id: string | null;
  staff_name: string | null;
  /** The customer's own reason when they gave one, otherwise the service. */
  service_name: string;
  source: string | null;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  start_at: string;
  end_at: string;
  status: string;
  /** Closed because the customer did not come. */
  no_show: boolean;
};

/** The database returns at most 1,000 rows, so the newest come first and the oldest are the ones left out. */
export async function loadAppointments(supabase: Client, businessId: string, from?: string, to?: string): Promise<OwnerAppointment[]> {
  let query = supabase
    .from("appointments")
    .select("id, service_id, staff_id, customer_name, customer_phone, customer_email, reason, source, start_at, end_at, status, no_show")
    .eq("business_id", businessId)
    .order("start_at", { ascending: false })
    .limit(1000);
  if (from) query = query.gte("start_at", from);
  if (to) query = query.lt("start_at", to);

  const [appointments, services, staff] = await Promise.all([
    query,
    supabase.from("services").select("id, name").eq("business_id", businessId),
    supabase.from("staff").select("id, name").eq("business_id", businessId),
  ]);
  if (appointments.error || services.error || staff.error) throw new Error("Unable to load appointments");

  const names = new Map(services.data.map((service) => [service.id, service.name as string]));
  const people = new Map(staff.data.map((member) => [member.id, member.name as string]));
  return appointments.data.map(({ reason, ...appointment }) => ({
    ...appointment,
    staff_name: people.get(appointment.staff_id) ?? null,
    service_name: reason ?? names.get(appointment.service_id) ?? "General appointment",
  }));
}
