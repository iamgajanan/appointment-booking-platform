"use client";

import { type Icon, List, SignOut, X } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { BrandMark, brandClass } from "@/components/brand";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type Section = { path: string; label: string; icon: Icon; group: string; /** Something to look at, such as new clients. */ count?: number };
type Props = {
  /** Where the sections live. Theirs are paths below it. */
  base: string;
  sections: Section[];
  /** What the main menu is called, for screen readers. */
  menuName: string;
  /** On phones, beside the menu button. */
  title: string;
  /** Above the menu, given the open section's path. */
  top?: (currentPath: string) => React.ReactNode;
  extraLinks?: { href: string; label: string; icon: Icon }[];
  email: string;
  notice?: React.ReactNode;
  children: React.ReactNode;
};

const linkClass = "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors lg:short:min-h-8";

/** The frame around the dashboard and the admin area: a menu on the left, or behind a button on phones. */
export function AppShell({ base, sections, menuName, title, top, extraLinks = [], email, notice, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const menu = useRef<HTMLDialogElement>(null);
  const current = sections.findLast((section) => pathname === `${base}${section.path}` || pathname.startsWith(`${base}${section.path}/`)) ?? sections[0];
  const groups = [...new Set(sections.map((section) => section.group))];
  useEffect(() => { menu.current?.close(); }, [pathname]);

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  // Shown twice: beside the page on large screens, and in the menu on phones.
  const navigation = (
    <div className="flex h-full flex-col">
      <Link href={base} className={cn(brandClass, "mb-6 px-3 max-lg:hidden lg:short:mb-3")}><BrandMark /> appointly</Link>
      {top?.(current.path)}
      <nav aria-label={menuName} className="grid gap-5 lg:short:gap-2.5">
        {groups.map((group) => (
          <div key={group} className="grid gap-0.5">
            <p className="px-3 pb-1 text-xs text-muted-foreground">{group}</p>
            {sections.filter((section) => section.group === group).map((section) => {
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
                  {section.count ? <span className="ml-auto rounded-md bg-marigold px-1.5 text-xs leading-5 font-bold text-foreground">{section.count}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-auto pt-6 lg:short:pt-2">
        {extraLinks.map((link) => <Link key={link.href} href={link.href} className={cn(linkClass, "hover:bg-muted")}><link.icon aria-hidden size={20} /> {link.label}</Link>)}
        <button type="button" onClick={signOut} className={cn(linkClass, "w-full hover:bg-muted")}>
          <SignOut aria-hidden size={20} /> Sign out
        </button>
        <p className="mt-2 truncate border-t border-border px-3 pt-3 text-xs text-muted-foreground">{email}</p>
      </div>
    </div>
  );

  return (
    <div data-app className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 overflow-y-auto border-r [scrollbar-width:thin] border-border bg-card px-4 py-6 lg:block lg:short:py-4">{navigation}</aside>

      <div className="sticky top-0 z-40 flex items-center gap-3 border-b border-border bg-card px-3 py-2 lg:hidden">
        <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted"><List aria-hidden size={24} /></button>
        <p className="min-w-0 truncate font-semibold">{title}</p>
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

      <main className="mx-auto w-full max-w-[120rem] px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12 2xl:px-10">
        {notice}
        <div key={pathname} className="page-enter">{children}</div>
      </main>

      {/* The first four sections are the ones used all day, so they are in reach of a thumb. */}
      <nav aria-label="Shortcuts" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {sections.slice(0, 4).map((section) => (
          <Link key={section.path} href={`${base}${section.path}`} aria-current={section === current ? "page" : undefined} className={cn("grid min-h-15 content-center justify-items-center gap-0.5 text-xs font-medium", section === current ? "text-primary" : "text-muted-foreground")}>
            <section.icon aria-hidden size={24} weight={section === current ? "fill" : "regular"} /> {section.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
