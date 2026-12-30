import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** The signed-in owner's business, or the 404 page. Every business page must call this itself: a layout does not protect its pages. */
export const requireOwnedBusiness = cache(async (id: string) => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: business } = await supabase
    .from("businesses")
    .select("id, name, slug, owner_name, category, timezone, phone, whatsapp_number, address, description, is_active, plan")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!business) notFound();

  return { supabase, user, business };
});
