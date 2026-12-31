import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

const BUSINESS_COLUMNS = "id, name, owner_id, timezone, is_active, whatsapp_enabled, whatsapp_instance";

/**
 * The person whose day this is, if the signed-in user may see it: that person, or the owner of the business.
 * Staff have no database access of their own, so every page and route for My day must call this.
 */
export async function findMyDayMember(staffId: string) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user || !isUuid(staffId)) return null;

  const supabase = createAdminClient();
  const { data: member, error } = await supabase.from("staff").select("id, name, business_id, user_id, is_active").eq("id", staffId).maybeSingle();
  if (error) throw new Error("Unable to load this person");
  if (!member) return null;
  const { data: business, error: businessError } = await supabase.from("businesses").select(BUSINESS_COLUMNS).eq("id", member.business_id).single();
  if (businessError) throw new Error("Unable to load this business");

  const isOwner = business.owner_id === user.id;
  if (!isOwner && !(member.user_id === user.id && member.is_active)) return null;
  return { supabase, user, isOwner, member: { id: member.id as string, name: member.name as string }, business: { ...business, timezone: (business.timezone as string | null) || "UTC" } };
}

export type MyDayMember = NonNullable<Awaited<ReturnType<typeof findMyDayMember>>>;

/** The people this login belongs to, one for each business they work at. */
export async function loadMemberships(userId: string) {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("staff").select("id, business_id").eq("user_id", userId).eq("is_active", true);
  if (error) throw new Error("Unable to load your work");
  if (!data.length) return [];
  const { data: businesses, error: businessError } = await supabase.from("businesses").select("id, name").in("id", data.map((item) => item.business_id));
  if (businessError) throw new Error("Unable to load your work");
  const names = new Map(businesses.map((business) => [business.id, business.name as string]));
  return data.map((item) => ({ staffId: item.id as string, businessName: names.get(item.business_id) ?? "" })).sort((a, b) => a.businessName.localeCompare(b.businessName));
}

export const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });
