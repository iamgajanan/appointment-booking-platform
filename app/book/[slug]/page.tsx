import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import BookingAvailabilityClient from "./booking-availability-client";

export const dynamic = "force-dynamic";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Row-level security only lets owners read these tables, and customers are not signed in.
  // Select public columns only: everything passed to the client below is visible to anyone.
  const supabase = createAdminClient();

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id, name, slug, category, timezone")
    .eq("slug", slug)
    .maybeSingle();

  if (businessError) throw new Error("Unable to load the booking page");
  if (!business) notFound();

  const { data: services, error: servicesError } = await supabase
    .from("services")
    .select("id, name, description, duration_minutes, price")
    .eq("business_id", business.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  if (servicesError) throw new Error("Unable to load the booking page");

  return (
    <BookingAvailabilityClient
      business={business}
      services={services ?? []}
    />
  );
}
