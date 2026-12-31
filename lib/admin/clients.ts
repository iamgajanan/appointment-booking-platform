import { notFound } from "next/navigation";
import { cache } from "react";
import { getPlatformAdmin } from "@/lib/auth/platform-admin";
import type { Plan } from "@/lib/plans";
import { createAdminClient } from "@/lib/supabase/admin";

/** The signed-in admin, or the 404 page. Every admin page must call this itself: a layout does not protect its pages. */
export const requireAdmin = cache(async () => {
  const user = await getPlatformAdmin();
  if (!user) notFound();
  return { user, supabase: createAdminClient() };
});

type Numbers = { bookings_30: number; total: number; last_booking: string | null };
export type Overview = {
  months: { month: string; clients: number; enquiries: number; bookings: number }[];
  bookings_30: number;
  bookings_previous_30: number;
  sources: Record<string, number>;
  texts_today: number;
  businesses: Record<string, Numbers>;
};
export type Client = {
  id: string; name: string; slug: string; category: string | null; phone: string | null; ownerName: string | null; timezone: string | null;
  isActive: boolean; plan: Plan; whatsAppInstance: string | null; createdAt: string;
  ownerEmail: string; ownerHasSignedIn: boolean; paidUntil: string | null; note: string | null;
  bookings30: number; bookingsTotal: number; lastBooking: string | null;
};
export type NewClient = {
  id: string; name: string; businessName: string; email: string; phone: string; city: string; businessType: string; plan: Plan | null; contacted: boolean; createdAt: string;
};

export const loadOverview = cache(async (): Promise<Overview> => {
  const { data, error } = await createAdminClient().rpc("admin_overview");
  if (error) throw new Error("Unable to load the numbers");
  return data as Overview;
});

/** Every client, newest first. */
export const loadClients = cache(async (): Promise<Client[]> => {
  const supabase = createAdminClient();
  const [businesses, accounts, overview] = await Promise.all([
    supabase.from("businesses").select("id, name, slug, category, phone, owner_name, timezone, is_active, owner_id, plan, whatsapp_instance, created_at").order("created_at", { ascending: false }),
    supabase.from("client_accounts").select("business_id, paid_until, note"),
    loadOverview(),
  ]);
  if (businesses.error || accounts.error) throw new Error("Unable to load clients");

  const ownerIds = [...new Set(businesses.data.map((business) => business.owner_id as string))];
  const owners = new Map(await Promise.all(ownerIds.map(async (id) => {
    const { data } = await supabase.auth.admin.getUserById(id);
    return [id, { email: data.user?.email ?? "Unknown", hasSignedIn: Boolean(data.user?.last_sign_in_at) }] as const;
  })));

  return businesses.data.map((business) => {
    const account = accounts.data.find((item) => item.business_id === business.id);
    const numbers = overview.businesses[business.id];
    const owner = owners.get(business.owner_id)!;
    return {
      id: business.id, name: business.name, slug: business.slug, category: business.category, phone: business.phone, ownerName: business.owner_name, timezone: business.timezone,
      isActive: business.is_active, plan: business.plan, whatsAppInstance: business.whatsapp_instance, createdAt: business.created_at,
      ownerEmail: owner.email, ownerHasSignedIn: owner.hasSignedIn, paidUntil: account?.paid_until ?? null, note: account?.note ?? null,
      bookings30: numbers?.bookings_30 ?? 0, bookingsTotal: numbers?.total ?? 0, lastBooking: numbers?.last_booking ?? null,
    };
  });
});

/** People who asked for Appointly on the website and are not active yet. */
export const loadNewClients = cache(async (): Promise<NewClient[]> => {
  const { data, error } = await createAdminClient().from("enquiries")
    .select("id, name, business_name, email, phone, city, business_type, plan, status, created_at")
    .in("status", ["waiting", "contacted"]).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("Unable to load new clients");
  return data.map((item) => ({
    id: item.id, name: item.name, businessName: item.business_name, email: item.email, phone: item.phone, city: item.city,
    businessType: item.business_type, plan: item.plan, contacted: item.status === "contacted", createdAt: item.created_at,
  }));
});

/** Days until a client's payment runs out: negative once it has. Null when no date is set. */
export function daysPaid(paidUntil: string | null, today: string) {
  return paidUntil ? Math.round((Date.parse(paidUntil) - Date.parse(today)) / 86_400_000) : null;
}
