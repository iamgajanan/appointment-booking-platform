import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/auth/platform-admin";
import { LAST_BUSINESS_COOKIE } from "@/lib/dashboard/last-business";
import { createClient } from "@/lib/supabase/server";
import DashboardClient from "./dashboard-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your business — Appointly" };

/** Opens the business this person used last, or their first one. The menu switches between them. */
export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: businesses, error } = await supabase.from("businesses").select("id").eq("owner_id", user.id).order("name");
  if (error) throw new Error("Unable to load businesses");
  if (businesses.length) {
    const last = (await cookies()).get(LAST_BUSINESS_COOKIE)?.value;
    redirect(`/dashboard/business/${(businesses.find((business) => business.id === last) ?? businesses[0]).id}`);
  }
  if (await isPlatformAdmin(user.id)) redirect("/admin");

  return <DashboardClient email={user.email ?? ""} />;
}
