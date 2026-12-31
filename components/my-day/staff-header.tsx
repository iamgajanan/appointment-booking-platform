"use client";

import { SignOut } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { secondaryButton } from "@/components/dashboard/ui";
import { createClient } from "@/lib/supabase/client";

export function StaffHeader({ businessName, staffId, places }: { businessName: string; staffId: string; places: { staffId: string; businessName: string }[] }) {
  const router = useRouter();
  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <span className="flex min-w-0 items-center gap-3"><BrandMark />
          {places.length > 1
            ? <select aria-label="Business" value={staffId} onChange={(event) => router.push(`/my-day/${event.target.value}`)} className="min-h-11 min-w-0 rounded-lg border border-input bg-card px-3 font-semibold">{places.map((place) => <option key={place.staffId} value={place.staffId}>{place.businessName}</option>)}</select>
            : <span className="truncate font-semibold">{businessName}</span>}
        </span>
        <button type="button" onClick={signOut} className={secondaryButton}><SignOut aria-hidden /> Sign out</button>
      </div>
    </header>
  );
}
