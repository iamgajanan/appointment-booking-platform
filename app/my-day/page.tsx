import { redirect } from "next/navigation";
import { loadMemberships } from "@/lib/my-day/access";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function MyDayIndex() {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) redirect("/login");
  const [first] = await loadMemberships(user.id);
  redirect(first ? `/my-day/${first.staffId}` : "/dashboard");
}
