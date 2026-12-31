import { getBusinessType } from "@/lib/booking/business-type";
import { ownerFirst, staffWord } from "@/lib/booking/staff";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import TeamClient from "./team-client";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const [staff, staffHours, hours] = await Promise.all([
    supabase.from("staff").select("id, name, role, is_owner, is_active, login_email").eq("business_id", id).order("created_at"),
    supabase.from("staff_hours").select("staff_id, day_of_week, start_time, end_time").eq("business_id", id).order("start_time"),
    supabase.from("business_hours").select("day_of_week, start_time, end_time").eq("business_id", id).order("start_time"),
  ]);
  if (staff.error || staffHours.error || hours.error) throw new Error("Unable to load the team");

  return <TeamClient businessId={id} {...staffWord(getBusinessType(business.category || business.name))} initialStaff={ownerFirst(staff.data)} initialHours={staffHours.data} openingHours={hours.data} />;
}
