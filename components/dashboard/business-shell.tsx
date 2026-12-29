"use client";

import { BrandMark } from "@/components/brand";
import { Bell, CalendarBlank, Clock, House, List, ListChecks, ShieldCheck, SignOut, Storefront, Tag, Users, UsersThree, WhatsappLogo, X } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { LAST_BUSINESS_COOKIE } from "@/lib/dashboard/last-business";
import { createClient } from "@/lib/supabase/client";

const SECTIONS = [
  { path: "", label: "Overview", icon: House, group: "Every day" },
  { path: "/calendar", label: "Calendar", icon: CalendarBlank, group: "Every day" },
  { path: "/appointments", label: "Appointments", icon: ListChecks, group: "Every day" },
  { path: "/customers", label: "Customers", icon: Users, group: "Every day" },
  { path: "/services", label: "Services", icon: Tag, group: "Your business" },
  { path: "/team", label: "Team", icon: UsersThree, group: "Your business" },
  { path: "/hours", label: "Hours and holidays", icon: Clock, group: "Your business" },
  { path: "/settings", label: "Business profile", icon: Storefront, group: "Your business" },
  { path: "/whatsapp", label: "WhatsApp", icon: WhatsappLogo, group: "Messages" },
  { path: "/notifications", label: "Notifications", icon: Bell, group: "Messages" },
];
const GROUPS = [...new Set(SECTIONS.map((section) => section.group))];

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

  const linkClass = "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors";
  // Shown twice: beside the page on large screens, and in the menu on phones.
  const navigation = (
    <div className="flex h-full flex-col">
      <Link href="/dashboard" className="mb-6 hidden w-fit items-center gap-2.5 px-3 font-heading text-2xl font-bold tracking-[-0.02em] lg:flex"><BrandMark /> appointly</Link>
      {businesses.length > 1 ? (
        <label className="mb-5 grid gap-1.5 px-1 text-xs font-medium text-muted-foreground">
          Business
          <select value={business.id} onChange={(event) => switchBusiness(event.target.value)} className="min-h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-semibold text-foreground sm:text-sm">
            {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      ) : (
        <p className="mb-5 px-3 font-semibold">{business.name}</p>
      )}
      <nav aria-label="Business" className="grid gap-5">
        {GROUPS.map((group) => (
          <div key={group} className="grid gap-0.5">
            <p className="px-3 pb-1 text-xs text-muted-foreground">{group}</p>
            {SECTIONS.filter((section) => section.group === group).map((section) => {
              const active = section === current;
              return (
                <Link
                  key={section.path}
                  href={`${base}${section.path}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => menu.current?.close()}
                  className={cn(linkClass, active ? "bg-accent font-semibold text-accent-foreground" : "text-foreground/80 hover:bg-muted hover:text-foreground")}
                >
                  <section.icon aria-hidden size={20} weight={active ? "fill" : "regular"} /> {section.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-auto pt-6">
        {isAdmin && <Link href="/admin" className={cn(linkClass, "hover:bg-muted")}><ShieldCheck aria-hidden size={20} /> Admin</Link>}
        <button type="button" onClick={signOut} className={cn(linkClass, "w-full hover:bg-muted")}>
          <SignOut aria-hidden size={20} /> Sign out
        </button>
        <p className="mt-2 truncate border-t border-border px-3 pt-3 text-xs text-muted-foreground">{email}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r border-border bg-card px-4 py-6 lg:block">{navigation}</aside>

      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-border bg-card px-3 py-2 lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted"><List aria-hidden size={24} /></button>
        <p className="min-w-0 truncate font-semibold">{business.name}</p>
      </div>
      <dialog
        ref={menu}
        aria-label="Menu"
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-card p-0 text-foreground backdrop:bg-foreground/50 open:animate-in open:slide-in-from-left motion-reduce:animate-none"
      >
        <div className="flex h-full flex-col overflow-y-auto px-4 py-3">
          <button type="button" aria-label="Close menu" onClick={() => menu.current?.close()} className="mb-1 grid size-11 shrink-0 place-items-center self-end rounded-lg hover:bg-muted"><X aria-hidden size={22} /></button>
          <div className="flex-1">{navigation}</div>
        </div>
      </dialog>

      <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-10 lg:pb-12">
        {!business.isActive && <p className="mb-6 rounded-lg border border-warning-foreground/25 bg-warning px-4 py-3 text-sm text-warning-foreground">Online booking is paused, so customers can&apos;t book right now. Contact Appointly to turn it back on.</p>}
        <div key={pathname} className="page-enter">{children}</div>
      </main>

      {/* The four screens used all day, in reach of a thumb. */}
      <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {SECTIONS.slice(0, 4).map((section) => (
          <Link key={section.path} href={`${base}${section.path}`} aria-current={section === current ? "page" : undefined} className={cn("grid min-h-15 content-center justify-items-center gap-0.5 text-xs font-medium", section === current ? "text-primary" : "text-muted-foreground")}>
            <section.icon aria-hidden size={24} weight={section === current ? "fill" : "regular"} /> {section.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
