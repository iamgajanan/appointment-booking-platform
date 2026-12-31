import { CaretRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { MonthBars } from "@/components/admin/month-bars";
import { cardClass, mutedText, PageHeader, primaryButton } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
import { daysPaid, loadClients, loadNewClients, loadOverview, requireAdmin } from "@/lib/admin/clients";
import { todayIn } from "@/lib/booking/availability";
import { formatDate } from "@/lib/format";
import { PLAN_KEYS, PLAN_OFFERS, PLANS } from "@/lib/plans";

const TIMEZONE = "Asia/Kolkata";
const SOURCES: [string, string][] = [["whatsapp", "WhatsApp"], ["website", "Booking page"], ["dashboard", "At the desk"]];

/** Growth in words. A percentage of zero, or of one or two, says nothing. */
function compare(now: number, before: number, period: string) {
  if (before < 5) return `${before} ${period}`;
  const change = Math.round(((now - before) / before) * 100);
  return change === 0 ? `Same as ${period}` : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% from ${before} ${period}`;
}

export default async function AdminDashboardPage() {
  await requireAdmin();
  const [clients, newClients, numbers] = await Promise.all([loadClients(), loadNewClients(), loadOverview()]);
  const today = todayIn(TIMEZONE);
  const active = clients.filter((client) => client.isActive);
  const [lastMonth, thisMonth] = numbers.months.slice(-2);
  const monthly = active.reduce((sum, client) => sum + PLAN_OFFERS[client.plan].monthly, 0);

  const due = active.map((client) => ({ client, days: daysPaid(client.paidUntil, today) })).filter(({ days }) => days !== null && days <= 7).sort((a, b) => a.days! - b.days!);
  const quiet = active.filter((client) => client.bookings30 === 0);
  const notSignedIn = active.filter((client) => !client.ownerHasSignedIn);
  const attention = [
    ...due.map(({ client, days }) => ({ client, text: days! < 0 ? `Payment ended ${-days!} ${days === -1 ? "day" : "days"} ago` : days === 0 ? "Payment ends today" : `Payment ends in ${days} ${days === 1 ? "day" : "days"}` })),
    ...notSignedIn.map((client) => ({ client, text: "Owner has never signed in" })),
    ...quiet.filter((client) => !notSignedIn.includes(client)).map((client) => ({ client, text: "No bookings in 30 days" })),
  ];

  const tiles = [
    { label: "Active clients", value: active.length, note: `${clients.length - active.length} paused`, href: "/admin/clients" },
    { label: "New clients this month", value: thisMonth.clients, note: `${lastMonth.clients} last month`, href: "/admin/clients" },
    { label: "Monthly value", value: `₹${monthly.toLocaleString("en-IN")}`, note: "Active clients at website prices", href: "/admin/clients" },
    { label: "Bookings in 30 days", value: numbers.bookings_30, note: compare(numbers.bookings_30, numbers.bookings_previous_30, "in the 30 days before"), href: "/admin/clients" },
  ];
  const booked = SOURCES.map(([key, label]) => ({ label, total: numbers.sources[key] ?? 0 }));

  return (
    <>
      <PageHeader title="Dashboard" description={`${formatDate(new Date().toISOString(), TIMEZONE)}. How Appointly is doing.`}>
        <Link href="/admin/clients/new" className={primaryButton}>+ Add client</Link>
      </PageHeader>

      {newClients.length > 0 && (
        <Link href="/admin/new-clients" className="mb-5 flex items-center justify-between gap-3 rounded-xl bg-warning p-5 text-warning-foreground hover:brightness-98">
          <span><span className="block font-heading text-xl font-semibold">{newClients.length} new {newClients.length === 1 ? "client is" : "clients are"} waiting</span><span className="text-sm">{newClients.slice(0, 3).map((client) => client.businessName).join(", ")}{newClients.length > 3 ? " and more" : ""}</span></span>
          <CaretRight aria-hidden className="size-5 shrink-0" />
        </Link>
      )}

      <div className="mb-5 grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4">
        {tiles.map((tile, index) => (
          <Link key={tile.label} href={tile.href} className={`p-4 hover:bg-muted sm:p-5 ${index % 2 ? "border-l border-border" : ""} ${index > 1 ? "border-t border-border lg:border-t-0" : ""} ${index === 2 ? "lg:border-l" : ""}`}>
            <span className="block text-sm font-medium">{tile.label}</span>
            <span className="mt-1 block font-heading text-4xl leading-none font-bold tracking-[-0.02em]">{tile.value}</span>
            <span className={`mt-2 block text-xs ${mutedText}`}>{tile.note}</span>
          </Link>
        ))}
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <MonthBars title="New clients by month" unit={["client", "clients"]} months={numbers.months.map(({ month, clients: value }) => ({ month, value }))} />
        <MonthBars title="Bookings made by month" unit={["booking", "bookings"]} months={numbers.months.map(({ month, bookings: value }) => ({ month, value }))} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] 2xl:grid-cols-2">
        <section aria-labelledby="attention" className={cardClass}>
          <h2 id="attention" className="text-xl font-semibold">Needs your attention</h2>
          {attention.length === 0 ? <p className={`mt-2 text-sm ${mutedText}`}>Nothing right now. Everyone is paid up, signed in and taking bookings.</p> : (
            <ul className="mt-2 divide-y divide-border">
              {attention.slice(0, 8).map(({ client, text }) => (
                <li key={`${client.id}-${text}`}><Link href={`/admin/clients/${client.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 py-2 text-sm hover:underline"><strong className="font-semibold">{client.name}</strong><span className={mutedText}>{text}</span></Link></li>
              ))}
            </ul>
          )}
        </section>
        <div className="grid gap-5 2xl:grid-cols-2">
          <section aria-labelledby="plans" className={cardClass}>
            <h2 id="plans" className="text-xl font-semibold">Clients by plan</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              {PLAN_KEYS.map((plan) => <div key={plan} className="flex justify-between gap-3"><dt>{PLANS[plan].name}</dt><dd className="font-semibold tabular-nums">{active.filter((client) => client.plan === plan).length}</dd></div>)}
            </dl>
          </section>
          <section aria-labelledby="sources" className={cardClass}>
            <h2 id="sources" className="text-xl font-semibold">Where bookings came from</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              {booked.map((source) => <div key={source.label} className="flex justify-between gap-3"><dt>{source.label}</dt><dd className="font-semibold tabular-nums">{source.total}</dd></div>)}
            </dl>
            <p className={`mt-3 text-xs ${mutedText}`}>Last 30 days, all clients</p>
          </section>
          {numbers.texts_today > 0 && <p className="text-sm">SMS in the last 24 hours: <Badge variant={numbers.texts_today >= 70 ? "warning" : "secondary"}>{numbers.texts_today} of 90</Badge></p>}
        </div>
      </div>
    </>
  );
}
