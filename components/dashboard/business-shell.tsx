"use client";

import { Bell, CalendarBlank, Clock, House, ListChecks, Queue, ShieldCheck, Storefront, Tag, Users, UsersThree, WhatsappLogo } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell, type Section } from "@/components/dashboard/app-shell";
import { LAST_BUSINESS_COOKIE } from "@/lib/dashboard/last-business";

const SECTIONS: Section[] = [
  { path: "", label: "Overview", icon: House, group: "Every day" },
  { path: "/my-day", label: "My day", icon: Queue, group: "Every day" },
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

type Props = {
  business: { id: string; name: string; isActive: boolean };
  businesses: { id: string; name: string }[];
  email: string;
  isAdmin: boolean;
  children: React.ReactNode;
};

export function BusinessShell({ business, businesses, email, isAdmin, children }: Props) {
  const router = useRouter();

  useEffect(() => {
    document.cookie = `${LAST_BUSINESS_COOKIE}=${business.id}; path=/dashboard; max-age=31536000; samesite=lax`;
  }, [business.id]);

  return (
    <AppShell
      base={`/dashboard/business/${business.id}`}
      sections={SECTIONS}
      menuName="Business"
      title={business.name}
      email={email}
      extraLinks={isAdmin ? [{ href: "/admin", label: "Admin", icon: ShieldCheck }] : []}
      top={(path) => businesses.length > 1 ? (
        <label className="mb-5 grid gap-1.5 px-1 lg:short:mb-3 text-xs font-medium text-muted-foreground">
          Business
          <select value={business.id} onChange={(event) => router.push(`/dashboard/business/${event.target.value}${path}`)} className="min-h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-semibold text-foreground sm:text-sm lg:short:min-h-9">
            {businesses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      ) : <p className="mb-5 px-3 font-semibold lg:short:mb-2">{business.name}</p>}
      notice={!business.isActive && <p className="mb-6 rounded-lg border border-warning-foreground/25 bg-warning px-4 py-3 text-sm text-warning-foreground">Online booking is paused, so customers can&apos;t book right now. Contact Appointly to turn it back on.</p>}
    >
      {children}
    </AppShell>
  );
}
