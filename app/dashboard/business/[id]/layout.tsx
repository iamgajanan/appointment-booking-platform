import type { Metadata } from "next";
import { BusinessShell } from "@/components/dashboard/business-shell";
import { isPlatformAdmin } from "@/lib/auth/platform-admin";
import { requireOwnedBusiness } from "@/lib/dashboard/business";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard — Appointly" };

export default async function BusinessLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { supabase, user, business } = await requireOwnedBusiness((await params).id);
  const [{ data: businesses }, isAdmin] = await Promise.all([
    supabase.from("businesses").select("id, name").eq("owner_id", user.id).order("name"),
    isPlatformAdmin(user.id),
  ]);

  return (
    <BusinessShell business={{ id: business.id, name: business.name, isActive: business.is_active }} businesses={businesses ?? []} email={user.email ?? ""} isAdmin={isAdmin}>
      {children}
    </BusinessShell>
  );
}
