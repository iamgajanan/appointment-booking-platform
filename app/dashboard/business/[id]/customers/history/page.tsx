import Link from "next/link";
import { cardClass, EmptyState, mutedText, PageHeader, StatusBadge } from "@/components/dashboard/ui";
import { describeVisit } from "@/lib/booking/staff";
import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { formatDateTime, formatTime } from "@/lib/format";

type Query = { email?: string; phone?: string; name?: string };

export default async function CustomerHistoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const { email, phone, name } = await searchParams;
  const { supabase, business } = await requireOwnedBusiness(id);
  const timezone = business.timezone || "UTC";

  const appointments = (await loadAppointments(supabase, id)).filter((item) =>
    email ? item.customer_email?.toLowerCase() === email.toLowerCase() : phone ? item.customer_phone === phone : item.customer_name === name);

  return (
    <>
      <Link href={`/dashboard/business/${id}/customers`} className="mb-4 inline-block text-sm font-medium text-primary underline underline-offset-3">← All customers</Link>
      <PageHeader title={appointments[0]?.customer_name ?? name ?? "Customer"} description={`${appointments.length} ${appointments.length === 1 ? "booking" : "bookings"}`} />
      {appointments.length === 0 ? <EmptyState title="No bookings found">This customer has no bookings with you.</EmptyState> : (
        <ul className="grid gap-3">
          {appointments.map((item) => (
            <li key={item.id} className={`${cardClass} flex flex-col justify-between gap-3 sm:flex-row sm:items-center`}>
              <div><p className="text-sm font-semibold">{formatDateTime(item.start_at, timezone)} – {formatTime(item.end_at, timezone)}</p><p className={`mt-1 text-sm ${mutedText}`}>{describeVisit(item.service_name, item.staff_name)}</p></div>
              <StatusBadge status={item.status} noShow={item.no_show} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
