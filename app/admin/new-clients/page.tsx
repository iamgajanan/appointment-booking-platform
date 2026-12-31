import { NewClients } from "@/components/admin/new-clients";
import { PageHeader } from "@/components/dashboard/ui";
import { loadNewClients, requireAdmin } from "@/lib/admin/clients";

export default async function NewClientsPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title="New clients" description="They asked for Appointly on your website. They can't sign in or take bookings until you activate them." />
      <NewClients clients={await loadNewClients()} />
    </>
  );
}
