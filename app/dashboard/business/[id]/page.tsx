import { CaretRight, Phone } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { cardClass, mutedText, PageHeader } from "@/components/dashboard/ui";
import { localDayBounds, todayIn } from "@/lib/booking/availability";
import { loadAppointments } from "@/lib/dashboard/appointments";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { describeVisit, loadActiveStaff } from "@/lib/booking/staff";
import { COMPLETED_COLOR, personColor } from "@/lib/calendar/colors";
import { formatDay } from "@/lib/calendar/dates";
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

  const [recent, services, hours, staff] = await Promise.all([
    loadAppointments(supabase, id, localDayBounds(todayIn(timezone, now - 30 * DAY), timezone).from),
    supabase.from("services").select("id").eq("business_id", id).eq("is_active", true).limit(1),
    supabase.from("business_hours").select("id").eq("business_id", id).limit(1),
    loadActiveStaff(supabase, id),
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
    { done: Boolean(business.owner_name), label: "Add the owner's name, so customers know who they see", href: `${base}/settings` },
    { done: Boolean(business.phone), label: "Add a phone number customers can call", href: `${base}/settings` },
  ].filter((step) => !step.done);

  const stats = [
    { label: "Today", value: todays.length, href: `${base}/calendar` },
    { label: "Next 7 days", value: nextWeek.length, href: `${base}/appointments` },
    { label: "Past, not closed", value: toClose.length, href: `${base}/appointments?show=past` },
  ];

  const next = todays.find((item) => item.status !== "completed" && Date.parse(item.end_at) > now);
  const row = (item: (typeof active)[number], when: string) => (
    <li key={item.id} className={`flex items-center gap-3 py-3 text-sm ${item.status === "completed" ? "opacity-60" : ""}`}>
      <span className="w-20 shrink-0 font-semibold tabular-nums">{when}</span>
      <span aria-hidden className={`h-9 w-1 shrink-0 rounded-full ${(item.status === "completed" ? COMPLETED_COLOR : personColor(staff, item.staff_id)).dot}`} />
      <span className="min-w-0 flex-1"><strong className="block truncate font-semibold">{item.customer_name}</strong><span className={`block truncate ${mutedText}`}>{describeVisit(item.service_name, item.staff_name)}</span></span>
      {item.customer_phone && <a href={`tel:${item.customer_phone}`} aria-label={`Call ${item.customer_name}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-primary hover:bg-accent"><Phone aria-hidden size={20} /></a>}
    </li>
  );

  return (
    <>
      <PageHeader title={business.name} description={`${formatDate(new Date(now).toISOString(), timezone)}. Times are in ${timezone}.`} />

      {setup.length > 0 && (
        <section aria-labelledby="setup" className="mb-5 rounded-xl bg-warning p-5 text-warning-foreground">
          <h2 id="setup" className="text-xl font-semibold">Finish setting up</h2>
          <ul className="mt-2">
            {setup.map((step) => <li key={step.label}><Link href={step.href} className="flex min-h-11 items-center justify-between gap-3 border-t border-warning-foreground/20 text-sm font-medium hover:underline">{step.label}<CaretRight aria-hidden /></Link></li>)}
          </ul>
        </section>
      )}

      <div className="mb-5 grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-card">
        {stats.map((stat) => (
          <Link key={stat.label} href={stat.href} className="px-4 py-3 hover:bg-muted sm:flex sm:items-baseline sm:gap-3 sm:px-6 sm:py-4">
            <span className="block font-heading text-4xl leading-none font-bold tabular-nums">{stat.value}</span>
            <span className={`mt-1 block text-sm ${mutedText}`}>{stat.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-labelledby="today" className={cardClass}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="today" className="text-2xl font-semibold">Today</h2>
            <Link href={`${base}/calendar`} className="text-sm font-medium text-primary hover:underline">Open calendar</Link>
          </div>
          {next && (
            <div className="mt-4 rounded-lg border-l-4 border-marigold bg-muted px-4 py-3">
              <p className={`text-sm ${mutedText}`}>{Date.parse(next.start_at) <= now ? "Now" : "Next"}, {formatTime(next.start_at, timezone)}</p>
              <p className="font-heading text-2xl font-semibold [overflow-wrap:anywhere]">{next.customer_name}</p>
              <p className="text-sm">{describeVisit(next.service_name, next.staff_name)}</p>
            </div>
          )}
          {todays.length === 0 ? <p className={`mt-3 text-sm ${mutedText}`}>No appointments today.</p> : <ul className="mt-2 divide-y divide-border">{todays.map((item) => row(item, formatTime(item.start_at, timezone)))}</ul>}
          <h2 className="mt-7 text-xl font-semibold">Coming up</h2>
          {later.length === 0
            ? <p className={`mt-2 text-sm ${mutedText}`}>Nothing booked yet. Share your booking link to get your next appointment.</p>
            : <ul className="mt-1 divide-y divide-border">{later.map((item) => row(item, `${formatDay(dateOf(item.start_at), { weekday: "short", day: "numeric" })}, ${formatTime(item.start_at, timezone)}`))}</ul>}
        </section>
        <ShareLink slug={business.slug} name={business.name} />
      </div>
    </>
  );
}
