import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import CustomersClient, { type Customer } from "./customers-client";

export default async function CustomersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);

  // Newest first, so each customer's first row holds their latest details.
  const customers = new Map<string, Customer>();
  for (const appointment of await loadAppointments(supabase, id)) {
    const key = appointment.customer_email?.toLowerCase() || appointment.customer_phone || appointment.customer_name.toLowerCase();
    const customer = customers.get(key) ?? {
      name: appointment.customer_name, phone: appointment.customer_phone, email: appointment.customer_email,
      total: 0, completed: 0, cancelled: 0, latest: appointment.start_at, services: [],
    };
    customer.total += 1;
    if (appointment.status === "completed") customer.completed += 1;
    if (appointment.status === "cancelled") customer.cancelled += 1;
    if (!customer.services.includes(appointment.service_name)) customer.services.push(appointment.service_name);
    customers.set(key, customer);
  }

  return <CustomersClient business={{ id: business.id, timezone: business.timezone || "UTC" }} customers={[...customers.values()]} />;
}
