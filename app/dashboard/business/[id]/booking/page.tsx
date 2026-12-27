import { permanentRedirect } from "next/navigation";

/** Booking setup is now split between Services and Hours. Keeps old bookmarks working. */
export default async function BookingSetupPage({ params }: { params: Promise<{ id: string }> }) {
  permanentRedirect(`/dashboard/business/${(await params).id}/services`);
}
