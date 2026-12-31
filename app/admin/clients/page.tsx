import Link from "next/link";
import { ClientList } from "@/components/admin/client-list";
import { PageHeader, primaryButton } from "@/components/dashboard/ui";
import { loadClients, requireAdmin } from "@/lib/admin/clients";
import { todayIn } from "@/lib/booking/availability";

export default async function ClientsPage() {
  await requireAdmin();
  const clients = await loadClients();
  return (
    <>
      <PageHeader title="Clients" description={`${clients.length} in total, ${clients.filter((client) => !client.isActive).length} paused.`}>
        <Link href="/admin/clients/new" className={primaryButton}>+ Add client</Link>
      </PageHeader>
      <ClientList clients={clients} today={todayIn("Asia/Kolkata")} />
    </>
  );
}
