import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientForm } from "@/components/admin/client-form";
import { PageHeader } from "@/components/dashboard/ui";
import { loadNewClients, requireAdmin } from "@/lib/admin/clients";

export default async function AddClientPage({ searchParams }: { searchParams: Promise<{ enquiry?: string | string[] }> }) {
  await requireAdmin();
  const { enquiry: id } = await searchParams;
  const enquiry = id ? (await loadNewClients()).find((client) => client.id === id) : null;
  if (enquiry === undefined) notFound();
  return (
    <>
      <Link href={enquiry ? "/admin/new-clients" : "/admin/clients"} className="mb-4 inline-block text-sm font-medium text-primary hover:underline">Back to {enquiry ? "new clients" : "clients"}</Link>
      <PageHeader title={enquiry ? `Activate ${enquiry.businessName}` : "Add a client"} description={enquiry ? `${enquiry.name} asked for Appointly from ${enquiry.city}.` : "For businesses that did not fill in the form on your website."} />
      <ClientForm enquiry={enquiry} />
    </>
  );
}
