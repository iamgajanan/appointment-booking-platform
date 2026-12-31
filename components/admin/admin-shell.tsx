"use client";

import { ChartLineUp, GearSix, House, UserPlus, Buildings } from "@phosphor-icons/react";
import { AppShell } from "@/components/dashboard/app-shell";

export function AdminShell({ email, newClients, ownsBusiness, children }: { email: string; newClients: number; ownsBusiness: boolean; children: React.ReactNode }) {
  return (
    <AppShell
      base="/admin"
      menuName="Admin"
      title="Admin"
      email={email}
      sections={[
        { path: "", label: "Dashboard", icon: ChartLineUp, group: "Your platform" },
        { path: "/new-clients", label: "New clients", icon: UserPlus, group: "Your platform", count: newClients },
        { path: "/clients", label: "Clients", icon: Buildings, group: "Your platform" },
        { path: "/settings", label: "Settings", icon: GearSix, group: "Your platform" },
      ]}
      extraLinks={ownsBusiness ? [{ href: "/dashboard", label: "My business", icon: House }] : []}
    >
      {children}
    </AppShell>
  );
}
