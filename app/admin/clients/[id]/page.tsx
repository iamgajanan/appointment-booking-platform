import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientSettings } from "@/components/admin/client-settings";
import { PageHeader } from "@/components/dashboard/ui";
import { loadClients, requireAdmin } from "@/lib/admin/clients";
import { describeCategory } from "@/lib/booking/business-type";
import { formatDate } from "@/lib/format";

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string | string[] }> }) {
  await requireAdmin();
  const [{ id }, { added }] = await Promise.all([params, searchParams]);
  const client = (await loadClients()).find((item) => item.id === id);
  if (!client) notFound();
  return (
    <>
      <Link href="/admin/clients" className="mb-4 inline-block text-sm font-medium text-primary hover:underline">Back to clients</Link>
      <PageHeader title={client.name} description={`${describeCategory(client.category)}. Client since ${formatDate(client.createdAt, "Asia/Kolkata")}.`} />
      <ClientSettings client={client} added={added === "1" ? "yes" : added === "no-email" ? "no-email" : null} />
    </>
  );
}
