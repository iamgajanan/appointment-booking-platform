import { BotKey } from "@/components/admin/plan-settings";
import { cardClass, mutedText, PageHeader } from "@/components/dashboard/ui";
import { Badge } from "@/components/ui/badge";
import { loadOverview, requireAdmin } from "@/lib/admin/clients";
import { isSmsConfigured } from "@/lib/notifications/sms";
import { PLAN_KEYS, PLAN_OFFERS, PLANS, SETUP_FEE } from "@/lib/plans";
import { getBotKeyStatus } from "@/lib/whatsapp/bot-key";
import { isEvolutionConfigured } from "@/lib/whatsapp/evolution";

export default async function AdminSettingsPage() {
  const { supabase } = await requireAdmin();
  const [botKey, numbers] = await Promise.all([getBotKeyStatus(supabase), loadOverview()]);
  // Only whether each one is set. The values stay on the server.
  const services = [
    { name: "Email", ready: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL), text: "Confirmations, reminders and login links" },
    { name: "WhatsApp", ready: isEvolutionConfigured(), text: "Messages from each client's own number" },
    { name: "SMS", ready: isSmsConfigured(), text: `${numbers.texts_today} of 90 sent in the last 24 hours` },
    { name: "SMS alerts for you", ready: Boolean(process.env.ADMIN_ALERT_PHONE), text: "A text when a new client fills in the form" },
    { name: "Error reports", ready: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN), text: "Problems are reported to Sentry" },
  ];
  return (
    <>
      <PageHeader title="Settings" description="What the whole platform uses." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section aria-labelledby="services" className={cardClass}>
          <h2 id="services" className="text-xl font-semibold">Services</h2>
          <ul className="mt-2 divide-y divide-border">
            {services.map((service) => <li key={service.name} className="flex items-center justify-between gap-4 py-3 text-sm"><span><strong className="block font-semibold">{service.name}</strong><span className={mutedText}>{service.text}</span></span><Badge variant={service.ready ? "success" : "warning"}>{service.ready ? "Set up" : "Not set up"}</Badge></li>)}
          </ul>
          <p className={`mt-2 text-xs ${mutedText}`}>You change these in Vercel, under Environment Variables.</p>
        </section>
        <div className="grid gap-5">
          <section aria-labelledby="prices" className={cardClass}>
            <h2 id="prices" className="text-xl font-semibold">Prices on your website</h2>
            <dl className="mt-3 grid gap-2 text-sm">
              {PLAN_KEYS.map((plan) => <div key={plan} className="flex justify-between gap-3"><dt>{PLANS[plan].name}</dt><dd className="font-semibold tabular-nums">₹{PLAN_OFFERS[plan].monthly.toLocaleString("en-IN")} a month</dd></div>)}
              <div className="flex justify-between gap-3"><dt>Setup, once</dt><dd className="font-semibold tabular-nums">₹{SETUP_FEE.toLocaleString("en-IN")}</dd></div>
            </dl>
          </section>
          <BotKey status={botKey} />
        </div>
      </div>
    </>
  );
}
