import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function isPlatformAdmin(userId: string) {
  const { data, error } = await createAdminClient().from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Unable to check platform access");
  return data !== null;
}

/** The signed-in platform admin, or null for everyone else. Every admin page and route must call this. */
export async function getPlatformAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user && (await isPlatformAdmin(user.id)) ? user : null;
}
