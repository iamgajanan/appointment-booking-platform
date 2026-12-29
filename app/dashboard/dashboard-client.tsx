"use client";

import { useRouter } from "next/navigation";
import { EmptyState, mutedText, secondaryButton } from "@/components/dashboard/ui";
import { CONTACT_EMAIL } from "@/lib/site";
import { createClient } from "@/lib/supabase/client";

/** What someone sees who can sign in but has no business. */
export default function DashboardClient({ email }: { email: string }) {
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
            <button type="button" onClick={signOut} className={secondaryButton}>Sign out</button>
          </div>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 py-10 lg:px-10">
        <h1 className="mb-6 text-3xl font-semibold tracking-[-1px]">Your business</h1>
        <EmptyState title="No business yet">Email <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and we will set yours up.</EmptyState>
      </section>
    </main>
  );
}
