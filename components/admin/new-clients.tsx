"use client";

import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState, failure, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { formatDateTime } from "@/lib/format";
import type { NewClient } from "@/lib/admin/clients";
import { PLANS } from "@/lib/plans";

export function NewClients({ clients }: { clients: NewClient[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);

  async function setStatus(client: NewClient, status: "waiting" | "contacted" | "declined") {
    if (status === "declined" && !window.confirm(`Remove ${client.businessName} from this list?`)) return;
    setSaving(true);
    setNotice(null);
    try {
      await sendJson(`/api/admin/enquiries/${client.id}`, "PATCH", { status });
      setNotice({ text: status === "contacted" ? `${client.businessName} is marked as contacted.` : status === "waiting" ? `${client.businessName} is waiting again.` : `${client.businessName} is off the list.`, failed: false });
      router.refresh();
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Notice notice={notice} />
      {clients.length === 0 && <EmptyState title="Nobody is waiting">When someone fills in the form on your website, they appear here and you get an email.</EmptyState>}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
        {clients.map((client) => (
          <article key={client.id} className="flex flex-col rounded-xl border border-border bg-card p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">{client.businessName}</h2>
              <Badge variant="warning">{client.contacted ? "Inactive · contacted" : "Inactive"}</Badge>
            </div>
            <p className={`mt-1 text-sm ${mutedText}`}>{client.businessType} in {client.city}</p>
            <dl className="mt-4 mb-6 grid gap-1 text-sm [overflow-wrap:anywhere]">
              <div><dt className="sr-only">Owner</dt><dd>{client.name}</dd></div>
              <div><dt className="sr-only">Phone</dt><dd><a className="font-semibold underline" href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}>{client.phone}</a></dd></div>
              <div><dt className="sr-only">Email</dt><dd>{client.email}</dd></div>
              <div><dt className="sr-only">Plan and date</dt><dd className={`text-xs ${mutedText}`}>{client.plan ? `Wants ${PLANS[client.plan].name}` : "Not sure which plan"} · {formatDateTime(client.createdAt, "Asia/Kolkata")}</dd></div>
            </dl>
            <div className="mt-auto grid gap-2">
              <Link href={`/admin/clients/new?enquiry=${client.id}`} className={primaryButton}>Activate</Link>
              <button type="button" disabled={saving} onClick={() => setStatus(client, client.contacted ? "waiting" : "contacted")} className={secondaryButton}>{client.contacted ? "Mark as not contacted" : "Mark as contacted"}</button>
              <button type="button" disabled={saving} onClick={() => setStatus(client, "declined")} className={secondaryButton}>Not interested</button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
