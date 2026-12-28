import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { loadSettings } from "@/lib/notifications/settings";
import { includesAi, includesWhatsApp } from "@/lib/plans";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { CONTACT_EMAIL } from "@/lib/site";
import WhatsAppClient from "./whatsapp-client";

export default async function WhatsAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, business } = await requireOwnedBusiness((await params).id);
  const aiOn = includesAi(business.plan) && (await loadSettings(supabase, business.id)).ai_receptionist;
  return (
    <>
      <PageHeader title="WhatsApp" description={aiOn ? "An assistant answers your WhatsApp messages and books appointments into your calendar." : "Confirmations and reminders go to your customers from your own number."} />
      {includesWhatsApp(business.plan)
        ? <WhatsAppClient businessId={business.id} businessName={business.name} aiOn={aiOn} />
        : <EmptyState title="WhatsApp is not in your plan">Email <a className="!underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> to add it to your business.</EmptyState>}
    </>
  );
}
