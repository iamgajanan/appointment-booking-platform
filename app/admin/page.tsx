import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBotKeyStatus } from "@/lib/whatsapp/bot-key";
import type { NewClient } from "./new-clients";
import AdminClient, { type AdminBusiness } from "./admin-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin — Appointly", robots: { index: false, follow: false } };

export default async function AdminPage() {
  const admin = await getPlatformAdmin();
  if (!admin) notFound();

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select("id, name, slug, category, is_active, owner_id, plan, whatsapp_instance")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Unable to load businesses");

  const { data: enquiries, error: enquiryError } = await supabase
    .from("enquiries")
    .select("id, name, business_name, email, phone, city, business_type, plan, status, created_at")
    .in("status", ["waiting", "contacted"])
    .order("created_at", { ascending: false })
    .limit(100);
  if (enquiryError) throw new Error("Unable to load new clients");
  const newClients: NewClient[] = enquiries.map((item) => ({
    id: item.id, name: item.name, businessName: item.business_name, email: item.email, phone: item.phone, city: item.city,
    businessType: item.business_type, plan: item.plan, contacted: item.status === "contacted", createdAt: item.created_at,
  }));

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
    plan: business.plan,
    whatsAppInstance: business.whatsapp_instance,
    ownerEmail: owners.get(business.owner_id)!.email,
    ownerHasSignedIn: owners.get(business.owner_id)!.hasSignedIn,
  }));

  return <AdminClient email={admin.email ?? ""} businesses={businesses} newClients={newClients} ownsBusiness={ownerIds.includes(admin.id)} botKey={await getBotKeyStatus(supabase)} />;
}
