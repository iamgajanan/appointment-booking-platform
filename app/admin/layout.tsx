import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { loadNewClients, requireAdmin } from "@/lib/admin/clients";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin — Appointly", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, supabase } = await requireAdmin();
  const [newClients, { data: own }] = await Promise.all([loadNewClients(), supabase.from("businesses").select("id").eq("owner_id", user.id).limit(1)]);
  return <AdminShell email={user.email ?? ""} newClients={newClients.length} ownsBusiness={Boolean(own?.length)}>{children}</AdminShell>;
}
