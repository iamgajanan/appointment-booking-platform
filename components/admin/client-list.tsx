"use client";

import { MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { chipClass, inputClass, mutedText } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
import { describeCategory } from "@/lib/booking/business-type";
import { type Client } from "@/lib/admin/clients";
import { formatDate } from "@/lib/format";
import { PLAN_KEYS, PLANS } from "@/lib/plans";

const FILTERS = [["all", "All"], ["active", "Active"], ["paused", "Paused"]] as const;
const date = (value: string | null) => (value ? formatDate(value, "Asia/Kolkata").replace(/^\w+, /, "") : "None yet");

export function ClientList({ clients, today }: { clients: Client[]; today: string }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [plan, setPlan] = useState("");
  const wanted = search.trim().toLowerCase();
  const shown = clients.filter((client) =>
    (filter === "all" || client.isActive === (filter === "active")) &&
    (!plan || client.plan === plan) &&
    [client.name, client.ownerName, client.ownerEmail, client.phone, client.category].some((value) => value?.toLowerCase().includes(wanted) || !wanted));

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-64 flex-1"><span className="sr-only">Search clients</span><MagnifyingGlass aria-hidden className="absolute top-1/2 left-3.5 size-4.5 -translate-y-1/2 text-muted-foreground" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, owner, email or phone" className={`${inputClass} pl-10`} /></label>
        <label className="w-40"><span className="sr-only">Plan</span><select value={plan} onChange={(event) => setPlan(event.target.value)} className={inputClass}><option value="">Any plan</option>{PLAN_KEYS.map((key) => <option key={key} value={key}>{PLANS[key].name}</option>)}</select></label>
        <div role="group" aria-label="Show" className="flex gap-2">{FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={chipClass(filter === key)}>{label}</button>)}</div>
      </div>

      {shown.length === 0 ? <p className="rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center text-sm">{clients.length ? "No client matches this." : "No clients yet. Add your first one."}</p> : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="block w-full text-left text-sm lg:table">
            <thead className="hidden border-b border-border text-xs text-muted-foreground lg:table-header-group">
              <tr>{["Client", "Plan", "Status", "Bookings, 30 days", "Last booking", "Paid until"].map((title) => <th key={title} scope="col" className="px-5 py-3 font-medium">{title}</th>)}</tr>
            </thead>
            <tbody className="block divide-y divide-border lg:table-row-group">
              {shown.map((client) => (
                <tr key={client.id} className="relative grid grid-cols-2 gap-x-4 gap-y-1 p-4 hover:bg-muted lg:table-row lg:p-0 lg:[&>td]:px-5 lg:[&>td]:py-3.5">
                  <td className="col-span-2">
                    <Link href={`/admin/clients/${client.id}`} className="font-semibold after:absolute after:inset-0">{client.name}</Link>
                    <span className={`block text-xs [overflow-wrap:anywhere] ${mutedText}`}>{describeCategory(client.category)}, {client.ownerEmail}</span>
                  </td>
                  <td>{PLANS[client.plan].name}</td>
                  <td><Badge variant={client.isActive ? "success" : "warning"}>{client.isActive ? "Active" : "Paused"}</Badge></td>
                  <td className="tabular-nums"><span className={`lg:hidden ${mutedText}`}>Bookings: </span>{client.bookings30}</td>
                  <td className="max-lg:hidden">{date(client.lastBooking)}</td>
                  <td>{client.paidUntil ? <span className={client.paidUntil < today ? "font-semibold text-destructive" : ""}><span className="lg:hidden">Paid until </span>{date(client.paidUntil)}</span> : <span className={mutedText}>No date set</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
