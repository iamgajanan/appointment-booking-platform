import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isPlatformAdmin } from "@/lib/auth/platform-admin";
import { createClient } from "@/lib/supabase/server";
import DashboardClient from "./dashboard-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your businesses — Appointly" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: businesses, error }, isAdmin] = await Promise.all([
    supabase.from("businesses").select("id, name, category, is_active").eq("owner_id", user.id).order("name"),
    isPlatformAdmin(user.id),
  ]);
  if (error) throw new Error("Unable to load businesses");

  if (isAdmin && businesses.length === 0) redirect("/admin");
  if (!isAdmin && businesses.length === 1) redirect(`/dashboard/business/${businesses[0].id}`);

  return <DashboardClient isAdmin={isAdmin} email={user.email ?? ""} businesses={businesses} />;
}
