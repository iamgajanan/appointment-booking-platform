"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { cardClass, EmptyState, mutedText, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { CONTACT_EMAIL } from "@/lib/site";
import { createClient } from "@/lib/supabase/client";
import { describeCategory } from "@/lib/booking/business-type";

type Business = { id: string; name: string; category: string | null; is_active: boolean };
type Props = { isAdmin: boolean; email: string; businesses: Business[] };

/** Where owners of several businesses choose one. Owners of a single business go straight to it. */
export default function DashboardClient({ isAdmin, email, businesses }: Props) {
  const router = useRouter();

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-[#f7f8f5] text-[#18221d]">
      <header className="border-b border-[#e2e9df] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4 lg:px-10">
          <span className="flex items-center gap-2 text-lg font-bold tracking-[-0.7px]"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d6edcf] text-[#315c39]">✳</span> appointly</span>
          <div className="flex items-center gap-3">
            <span className={`hidden text-sm sm:inline ${mutedText}`}>{email}</span>
            {isAdmin && <Link href="/admin" className={primaryButton}>Admin</Link>}
            <button type="button" onClick={signOut} className={secondaryButton}>Sign out</button>
          </div>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 py-10 lg:px-10">
        <h1 className="mb-6 text-3xl font-semibold tracking-[-1px]">Your businesses</h1>
        {businesses.length === 0 ? (
          <EmptyState title="No businesses yet">Email <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we will set yours up.</EmptyState>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {businesses.map((business) => (
              <Link key={business.id} href={`/dashboard/business/${business.id}`} className={`${cardClass} hover:border-[#8cac88]`}>
                <span className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">{business.name}</h2>{!business.is_active && <span className="rounded-full bg-[#fff3d9] px-3 py-1 text-xs font-bold text-[#6f4b0c]">Paused</span>}</span>
                <span className={`mt-1 block text-sm ${mutedText}`}>{describeCategory(business.category)}</span>
                <span className="mt-6 block text-sm font-semibold text-[#315c39]">Open dashboard →</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
