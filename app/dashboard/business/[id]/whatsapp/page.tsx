import { EmptyState, PageHeader } from "@/components/dashboard/ui";
import { requireOwnedBusiness } from "@/lib/dashboard/business";
import { CONTACT_EMAIL } from "@/lib/site";
import WhatsAppClient from "./whatsapp-client";

export default async function WhatsAppPage({ params }: { params: Promise<{ id: string }> }) {
  const { business } = await requireOwnedBusiness((await params).id);
  return (
    <>
      <PageHeader title="WhatsApp" description="An assistant answers your WhatsApp messages and books appointments into your calendar." />
      {business.whatsapp_enabled
        ? <WhatsAppClient businessId={business.id} businessName={business.name} />
        : <EmptyState title="WhatsApp booking is not turned on">Email <a className="!underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> to add it to your business.</EmptyState>}
    </>
  );
}
