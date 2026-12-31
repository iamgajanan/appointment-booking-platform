import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MyDayClient } from "@/components/my-day/my-day";
import { StaffHeader } from "@/components/my-day/staff-header";
import { findMyDayMember, loadMemberships } from "@/lib/my-day/access";
import { loadMyDay } from "@/lib/my-day/day";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My day — Appointly", robots: { index: false, follow: false } };

/** What doctors and stylists see when they sign in: their own appointments and nothing else. */
export default async function StaffMyDayPage({ params }: { params: Promise<{ staffId: string }> }) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/login");
  const access = await findMyDayMember((await params).staffId);
  if (!access) notFound();
  const places = await loadMemberships(user.id);
  // eslint-disable-next-line react-hooks/purity -- rendered for each request
  const now = Date.now();
  return (
    <div data-app className="min-h-dvh">
      <StaffHeader businessName={access.business.name} staffId={access.member.id} places={places} />
      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <MyDayClient key={access.member.id} staffId={access.member.id} name={access.member.name} timezone={access.business.timezone} initialDay={await loadMyDay(access)} initialNow={now} />
      </main>
    </div>
  );
}
