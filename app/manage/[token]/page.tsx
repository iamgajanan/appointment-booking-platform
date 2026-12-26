import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getChangeBlock } from "@/lib/booking/change-rules";
import { readManageToken } from "@/lib/booking/manage-link";
import { loadManagedAppointment } from "@/lib/booking/managed-appointment";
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
  const managed = appointmentId ? await loadManagedAppointment(createAdminClient(), appointmentId) : null;
  if (!managed) notFound();

  const { appointment, business, timezone } = managed;
  // Only what the page shows: everything passed here is visible in the browser.
  return (
    <ManageClient
      business={{ name: business.name, slug: business.slug, phone: business.phone, timezone }}
      serviceId={appointment.service_id}
      serviceName={managed.serviceName}
      noticeHours={managed.noticeHours}
      initialAppointment={{ start_at: appointment.start_at, status: appointment.status }}
      initialBlock={getChangeBlock(appointment, managed.noticeHours)}
    />
  );
}
