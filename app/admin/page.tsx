import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBotKeyStatus } from "@/lib/whatsapp/bot-key";
import AdminClient, { type AdminBusiness } from "./admin-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin — Appointly", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const admin = await getPlatformAdmin();
  if (!admin) notFound();

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select("id, name, slug, category, is_active, owner_id, whatsapp_enabled, whatsapp_instance")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Unable to load businesses");

  const ownerIds = [...new Set(data.map((business) => business.owner_id as string))];
  const owners = new Map(await Promise.all(ownerIds.map(async (id) => {
    const { data: owner } = await supabase.auth.admin.getUserById(id);
    return [id, { email: owner.user?.email ?? "Unknown", hasSignedIn: Boolean(owner.user?.last_sign_in_at) }] as const;
  })));

  const businesses: AdminBusiness[] = data.map((business) => ({
    id: business.id,
    name: business.name,
    slug: business.slug,
    category: business.category,
    isActive: business.is_active,
    whatsAppEnabled: business.whatsapp_enabled,
    whatsAppInstance: business.whatsapp_instance,
    ownerEmail: owners.get(business.owner_id)!.email,
    ownerHasSignedIn: owners.get(business.owner_id)!.hasSignedIn,
  }));

  return <AdminClient email={admin.email ?? ""} businesses={businesses} botKey={await getBotKeyStatus(supabase)} />;
}
