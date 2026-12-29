"use client";

import { Bell, CalendarBlank, Clock, House, List, ListChecks, ShieldCheck, SignOut, Storefront, Tag, Users, UsersThree, WhatsappLogo, X } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { LAST_BUSINESS_COOKIE } from "@/lib/dashboard/last-business";
import { createClient } from "@/lib/supabase/client";

const SECTIONS = [
  { path: "", label: "Overview", icon: House },
  { path: "/calendar", label: "Calendar", icon: CalendarBlank },
  { path: "/appointments", label: "Appointments", icon: ListChecks },
  { path: "/customers", label: "Customers", icon: Users },
  { path: "/services", label: "Services", icon: Tag },
  { path: "/team", label: "Team", icon: UsersThree },
  { path: "/hours", label: "Hours and holidays", icon: Clock },
  { path: "/whatsapp", label: "WhatsApp", icon: WhatsappLogo },
  { path: "/notifications", label: "Notifications", icon: Bell },
  { path: "/settings", label: "Business profile", icon: Storefront },
];

type Props = {
  business: { id: string; name: string; isActive: boolean };
  businesses: { id: string; name: string }[];
  email: string;
  isAdmin: boolean;
  children: React.ReactNode;
};

export function BusinessShell({ business, businesses, email, isAdmin, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const base = `/dashboard/business/${business.id}`;
  const current = SECTIONS.findLast((section) => pathname === `${base}${section.path}` || pathname.startsWith(`${base}${section.path}/`)) ?? SECTIONS[0];

  useEffect(() => {
    document.cookie = `${LAST_BUSINESS_COOKIE}=${business.id}; path=/dashboard; max-age=31536000; samesite=lax`;
  }, [business.id]);

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  function switchBusiness(id: string) {
    menu.current?.close();
    router.push(`/dashboard/business/${id}${current.path}`);
  }

  // Shown twice: beside the page on large screens, and in the menu on phones.
  const navigation = (
    <div className="flex h-full flex-col">
      <Link href="/dashboard" className="mb-6 hidden items-center gap-2 px-3 text-lg font-bold tracking-[-0.7px] lg:flex">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d6edcf] text-[#315c39]">✳</span> appointly
      </Link>
      {businesses.length > 1 ? (
        <label className="mb-5 grid gap-1 px-1 text-xs font-bold text-[#5f6d63]">
          Business
          <select value={business.id} onChange={(event) => switchBusiness(event.target.value)} className="w-full rounded-xl border border-[#d5dfd0] bg-white px-3 py-2.5 text-base font-semibold text-[#17221d] sm:text-sm">
            {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      ) : (
        <p className="mb-5 px-3 text-sm font-semibold">{business.name}</p>
      )}
      <nav aria-label="Business" className="grid gap-1">
        {SECTIONS.map((section) => {
          const active = section === current;
          return (
            <Link
              key={section.path}
              href={`${base}${section.path}`}
              aria-current={active ? "page" : undefined}
              onClick={() => menu.current?.close()}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${active ? "bg-[#e3f0dd] text-[#1d3d25]" : "text-[#4a5a4f] hover:bg-[#f1f5ee]"}`}
            >
              <section.icon aria-hidden size={20} weight={active ? "fill" : "regular"} /> {section.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto pt-6">
        {isAdmin && <Link href="/admin" className="mb-3 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#4a5a4f] hover:bg-[#f1f5ee]"><ShieldCheck aria-hidden size={20} /> Admin</Link>}
        <p className="truncate px-3 text-xs text-[#5f6d63]">{email}</p>
        <button type="button" onClick={signOut} className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-[#4a5a4f] hover:bg-[#f1f5ee]">
          <SignOut aria-hidden size={20} /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f7f8f5] text-[#18221d] lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-[#e2e9df] bg-white px-4 py-6 lg:block">{navigation}</aside>

      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-[#e2e9df] bg-white px-4 py-3 lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#d5dfd0]"><List aria-hidden size={22} /></button>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold">{business.name}</p>
          <p className="text-xs text-[#5f6d63]">{current.label}</p>
        </div>
      </div>
      <dialog
        ref={menu}
        aria-label="Menu"
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-white p-0 text-[#18221d] backdrop:bg-black/40 open:animate-in open:slide-in-from-left motion-reduce:animate-none"
      >
        <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
          <button type="button" aria-label="Close menu" onClick={() => menu.current?.close()} className="mb-2 grid h-11 w-11 shrink-0 place-items-center self-end rounded-xl"><X aria-hidden size={22} /></button>
          <div className="flex-1">{navigation}</div>
        </div>
      </dialog>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        {!business.isActive && <p className="mb-6 rounded-2xl border border-[#f0d9a8] bg-[#fff6e0] px-5 py-4 text-sm text-[#6f4b0c]">Online booking is paused, so customers can&apos;t book right now. Contact Appointly to turn it back on.</p>}
        <div key={pathname} className="page-enter">{children}</div>
      </main>
    </div>
  );
}
