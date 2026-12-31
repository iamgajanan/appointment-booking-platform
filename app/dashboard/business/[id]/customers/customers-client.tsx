"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { cardClass, EmptyState, inputClass, mutedText, PageHeader } from "@/components/dashboard/ui";
import { formatDate } from "@/lib/format";

export type Customer = { name: string; phone: string | null; email: string | null; total: number; completed: number; cancelled: number; latest: string; services: string[] };
type Props = { business: { id: string; timezone: string }; customers: Customer[] };

export default function CustomersClient({ business, customers }: Props) {
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () => customers.filter((customer) => [customer.name, customer.phone, customer.email, ...customer.services].join(" ").toLowerCase().includes(query.trim().toLowerCase())),
    [customers, query],
  );

  function historyUrl(customer: Customer) {
    const params = new URLSearchParams({ name: customer.name });
    if (customer.email) params.set("email", customer.email);
    else if (customer.phone) params.set("phone", customer.phone);
    return `/dashboard/business/${business.id}/customers/history?${params}`;
  }

  return (
    <>
      <PageHeader title="Customers" description={`${customers.length} ${customers.length === 1 ? "customer has" : "customers have"} booked with you.`} />
      <input type="search" aria-label="Search customers" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, phone, email or service" className={`${inputClass} mb-5`} />
      {visible.length === 0 ? <EmptyState title="No customers found">Customers appear here after they book.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
          {visible.map((customer) => (
            <article key={`${customer.email}-${customer.phone}-${customer.name}`} className={`${cardClass} flex flex-col`}>
              <h2 className="text-xl font-semibold">{customer.name}</h2>
              <p className={`mt-1 break-all text-sm ${mutedText}`}>
                {customer.phone ? <a href={`tel:${customer.phone}`} className="font-medium text-primary underline underline-offset-3">{customer.phone}</a> : "No phone number"}
                {customer.email && <><br />{customer.email}</>}
              </p>
              <p className="mt-3 text-sm">{customer.total} {customer.total === 1 ? "booking" : "bookings"}, {customer.completed} completed, {customer.cancelled} cancelled</p>
              <p className={`mb-4 mt-1 text-sm ${mutedText}`}>{customer.services.join(", ")} · latest {formatDate(customer.latest, business.timezone)}</p>
              <Link href={historyUrl(customer)} className="mt-auto text-sm font-medium text-primary underline underline-offset-3">View history</Link>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
