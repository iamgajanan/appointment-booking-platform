import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getChangeBlock } from "@/lib/booking/change-rules";
import { readManageToken } from "@/lib/booking/manage-link";
import { loadManagedAppointment } from "@/lib/booking/managed-appointment";
import { loadActiveStaff } from "@/lib/booking/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import ManageClient from "./manage-client";

export const dynamic = "force-dynamic";
// The address itself is the key to the appointment, so keep it out of search engines and other sites' logs.
export const metadata: Metadata = {
  title: "Your appointment — Appointly",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function ManageAppointmentPage({ params }: { params: Promise<{ token: string }> }) {
  const appointmentId = readManageToken((await params).token);
  const supabase = createAdminClient();
  const managed = appointmentId ? await loadManagedAppointment(supabase, appointmentId) : null;
  if (!managed) notFound();

  const { appointment, business, timezone } = managed;
  // Someone who has left can keep past visits, but a move then goes to anyone.
  const isActive = (await loadActiveStaff(supabase, business.id)).some((member) => member.id === appointment.staff_id);
  // Only what the page shows: everything passed here is visible in the browser.
  return (
    <ManageClient
      business={{ name: business.name, slug: business.slug, phone: business.phone, timezone }}
      serviceId={appointment.service_id}
      staffId={isActive ? appointment.staff_id : null}
      serviceName={managed.serviceName}
      noticeHours={managed.noticeHours}
      initialAppointment={{ start_at: appointment.start_at, status: appointment.status }}
      needsAnswer={appointment.awaiting_reply}
      initialBlock={getChangeBlock(appointment, managed.noticeHours)}
    />
  );
}
