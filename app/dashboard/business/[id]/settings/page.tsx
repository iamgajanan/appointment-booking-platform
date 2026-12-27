import { requireOwnedBusiness } from "@/lib/dashboard/business";
import ProfileClient from "./profile-client";

export default async function BusinessProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { business } = await requireOwnedBusiness((await params).id);
  return <ProfileClient business={business} />;
}
