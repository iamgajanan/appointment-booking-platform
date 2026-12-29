import { mutedText, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { formatDateTime } from "@/lib/format";
import { type Plan, PLANS } from "@/lib/plans";

export type NewClient = {
  id: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  city: string;
  businessType: string;
  plan: Plan | null;
  contacted: boolean;
  createdAt: string;
};

type Props = { clients: NewClient[]; saving: boolean; onActivate: (client: NewClient) => void; onStatus: (client: NewClient, status: "waiting" | "contacted" | "declined") => void };

/** People who asked for Appointly on the website. They cannot sign in until they are activated. */
export function NewClients({ clients, saving, onActivate, onStatus }: Props) {
  if (clients.length === 0) return null;
  return (
    <section aria-labelledby="new-clients" className="mb-12">
      <h2 id="new-clients" className="text-2xl font-semibold tracking-[-0.7px]">New clients</h2>
      <p className={`mt-2 text-sm ${mutedText}`}>They can&apos;t sign in or take bookings until you activate them.</p>
      <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {clients.map((client) => (
          <article key={client.id} className="flex flex-col rounded-3xl border border-[#e2e9df] bg-white p-6">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-xl font-semibold [overflow-wrap:anywhere]">{client.businessName}</h3>
              <span className="shrink-0 rounded-full bg-[#fff3d9] px-3 py-1 text-xs font-bold text-[#7a5410]">{client.contacted ? "Inactive · contacted" : "Inactive"}</span>
            </div>
            <p className={`mt-1 text-sm ${mutedText}`}>{client.businessType} in {client.city}</p>
            <dl className="mt-4 mb-6 grid gap-1 text-sm [overflow-wrap:anywhere]">
              <div><dt className="sr-only">Owner</dt><dd>{client.name}</dd></div>
              <div><dt className="sr-only">Phone</dt><dd><a className="font-semibold underline" href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}>{client.phone}</a></dd></div>
              <div><dt className="sr-only">Email</dt><dd>{client.email}</dd></div>
              <div><dt className="sr-only">Plan and date</dt><dd className={`text-xs ${mutedText}`}>{client.plan ? `Wants ${PLANS[client.plan].name}` : "Not sure which plan"} · {formatDateTime(client.createdAt, "Asia/Kolkata")}</dd></div>
            </dl>
            <div className="mt-auto grid gap-2">
              <button type="button" disabled={saving} onClick={() => onActivate(client)} className={primaryButton}>Activate</button>
              <button type="button" disabled={saving} onClick={() => onStatus(client, client.contacted ? "waiting" : "contacted")} className={secondaryButton}>{client.contacted ? "Mark as not contacted" : "Mark as contacted"}</button>
              <button type="button" disabled={saving} onClick={() => onStatus(client, "declined")} className={secondaryButton}>Not interested</button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
