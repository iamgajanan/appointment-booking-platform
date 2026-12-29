import Link from "next/link";
import { cardClass, EmptyState, mutedText, PageHeader } from "@/components/dashboard/ui";
import { localDayBounds, todayIn } from "@/lib/booking/availability";
import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { describeVisit } from "@/lib/booking/staff";
import { formatDate, formatTime } from "@/lib/format";
import ShareLink from "./share-link";

const DAY = 86_400_000;

export default async function OverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const base = `/dashboard/business/${business.id}`;
  const timezone = business.timezone || "UTC";
  // This page is rendered for each request, so reading the clock is safe.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const today = todayIn(timezone, now);
  const dateOf = (value: string) => todayIn(timezone, Date.parse(value));

  const [recent, services, hours] = await Promise.all([
    loadAppointments(supabase, id, localDayBounds(todayIn(timezone, now - 30 * DAY), timezone).from),
    supabase.from("services").select("id").eq("business_id", id).eq("is_active", true).limit(1),
    supabase.from("business_hours").select("id").eq("business_id", id).limit(1),
  ]);

  const active = recent.filter((item) => item.status !== "cancelled").reverse();
  const todays = active.filter((item) => dateOf(item.start_at) === today);
  const upcoming = active.filter((item) => item.status !== "completed" && Date.parse(item.start_at) > now);
  const nextWeek = upcoming.filter((item) => Date.parse(item.start_at) < now + 7 * DAY);
  const toClose = active.filter((item) => item.status !== "completed" && Date.parse(item.end_at) <= now);
  const later = upcoming.filter((item) => dateOf(item.start_at) !== today).slice(0, 5);

  const setup = [
    { done: Boolean(services.data?.length), label: "Add your first service", href: `${base}/services` },
    { done: Boolean(hours.data?.length), label: "Set your opening hours", href: `${base}/hours` },
    { done: Boolean(business.phone), label: "Add a phone number customers can call", href: `${base}/settings` },
  ].filter((step) => !step.done);

  const stats = [
    { label: "Today", value: todays.length, href: `${base}/calendar` },
    { label: "Next 7 days", value: nextWeek.length, href: `${base}/appointments` },
    { label: "Past, not closed", value: toClose.length, href: `${base}/appointments?show=past` },
  ];

  return (
    <>
      <PageHeader title={business.name} description={`${formatDate(new Date(now).toISOString(), timezone)} · times in ${timezone}`} />

      {setup.length > 0 && (
        <section aria-labelledby="setup" className={`${cardClass} mb-5`}>
          <h2 id="setup" className="text-lg font-semibold">Finish setting up</h2>
          <ul className="mt-3 grid gap-2">
            {setup.map((step) => <li key={step.href}><Link href={step.href} className="flex justify-between gap-3 rounded-xl border border-[#e2e9df] px-4 py-3 text-sm font-semibold hover:bg-[#f3f8f0]">{step.label}<span aria-hidden>→</span></Link></li>)}
          </ul>
        </section>
      )}

      <div className="mb-5 grid grid-cols-3 gap-3 sm:gap-5">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className={`${cardClass} hover:border-[#a9c3a4]`}>
            <span className={`block text-xs font-bold ${mutedText}`}>{stat.label}</span>
            <span className="mt-2 block text-3xl font-semibold">{stat.value}</span>
          </Link>
        ))}
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section aria-labelledby="today" className={cardClass}>
          <h2 id="today" className="text-lg font-semibold">Today</h2>
          {todays.length === 0 ? <p className={`mt-3 text-sm ${mutedText}`}>No appointments today.</p> : (
            <ul className="mt-3 divide-y divide-[#edf1ea]">
              {todays.map((item) => (
                <li key={item.id} className="flex items-baseline gap-4 py-3 text-sm">
                  <span className="w-20 shrink-0 font-semibold">{formatTime(item.start_at, timezone)}</span>
                  <span className="min-w-0 flex-1"><strong className="block truncate">{item.customer_name}</strong><span className={mutedText}>{describeVisit(item.service_name, item.staff_name)}</span></span>
                  {item.customer_phone && <a href={`tel:${item.customer_phone}`} className="shrink-0 font-semibold !text-[#315c39] !underline">Call</a>}
                </li>
              ))}
            </ul>
          )}
          <h2 className="mt-6 text-lg font-semibold">Coming up</h2>
          {later.length === 0 ? <div className="mt-3"><EmptyState title="Nothing booked yet">Share your booking link to get your next appointment.</EmptyState></div> : (
            <ul className="mt-3 divide-y divide-[#edf1ea]">
              {later.map((item) => (
                <li key={item.id} className="py-3 text-sm">
                  <strong>{item.customer_name}</strong>
                  <span className={`block ${mutedText}`}>{formatDate(item.start_at, timezone)}, {formatTime(item.start_at, timezone)} · {describeVisit(item.service_name, item.staff_name)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <ShareLink slug={business.slug} name={business.name} />
      </div>
    </>
  );
}
