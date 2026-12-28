import { getBusinessType } from "@/lib/booking/business-type";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import ServicesClient from "./services-client";

export default async function ServicesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, business } = await requireOwnedBusiness(id);
  const { data, error } = await supabase.from("services").select("id, name, description, duration_minutes, price, is_active").eq("business_id", id).order("created_at");
  if (error) throw new Error("Unable to load services");

  return <ServicesClient businessId={id} type={getBusinessType(business.category || business.name)} initialServices={data} />;
}
