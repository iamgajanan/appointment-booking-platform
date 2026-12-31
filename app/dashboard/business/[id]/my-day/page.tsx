import Link from "next/link";
import { notFound } from "next/navigation";
import { MyDayClient } from "@/components/my-day/my-day";
import { chipClass, EmptyState, PageHeader } from "@/components/dashboard/ui";
import { loadActiveStaff } from "@/lib/booking/staff";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { findMyDayMember } from "@/lib/my-day/access";
import { loadMyDay } from "@/lib/my-day/day";

/** The owner's own queue, and everyone else's. */
export default async function OwnerMyDayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ who?: string | string[] }> }) {
  const [{ id }, { who }] = await Promise.all([params, searchParams]);
  const { supabase } = await requireOwnedBusiness(id);
  const staff = await loadActiveStaff(supabase, id);
  if (!staff.length) return <><PageHeader title="My day" description="Who is next, and who is waiting." /><EmptyState title="Nobody in the team yet">Add the owner&apos;s name in Business profile, or add people in Team.</EmptyState></>;

  const member = staff.find((person) => person.id === who) ?? staff[0];
  const access = await findMyDayMember(member.id);
  if (!access) notFound();
  // eslint-disable-next-line react-hooks/purity -- rendered for each request
  const now = Date.now();
  return (
    <>
      {staff.length > 1 && (
        <nav aria-label="Whose day" className="mb-5 flex gap-2 overflow-x-auto pb-1">
          {staff.map((person) => <Link key={person.id} href={`?who=${person.id}`} aria-current={person.id === member.id ? "page" : undefined} className={chipClass(person.id === member.id)}>{person.name}</Link>)}
        </nav>
      )}
      <MyDayClient key={member.id} staffId={member.id} name={member.name} timezone={access.business.timezone} initialDay={await loadMyDay(access)} initialNow={now} />
    </>
  );
}
