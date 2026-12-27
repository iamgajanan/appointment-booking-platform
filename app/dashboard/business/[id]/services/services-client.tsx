"use client";

import { type FormEvent, useState } from "react";
import { cardClass, EmptyState, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, PageHeader, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";

type Service = { id: string; name: string; description: string | null; duration_minutes: number; price: number; is_active: boolean };
type Form = { id: string | null; name: string; description: string; durationMinutes: number; price: string };

const NEW_SERVICE: Form = { id: null, name: "", description: "", durationMinutes: 30, price: "" };
const DURATIONS = [15, 30, 45, 60, 90, 120];

export default function ServicesClient({ businessId, initialServices }: { businessId: string; initialServices: Service[] }) {
  const [services, setServices] = useState(initialServices);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const url = `/api/businesses/${businessId}/services`;

  async function run(action: () => Promise<string>) {
    setSaving(true);
    setNotice(null);
    try {
      setNotice({ text: await action(), failed: false });
    } catch (error) {
      setNotice(failure(error));
    } finally {
      setSaving(false);
    }
  }

  function replace(service: Service) {
    setServices((current) => current.map((item) => (item.id === service.id ? service : item)));
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    void run(async () => {
      const { id, ...details } = form;
      const { service } = id ? await sendJson(`${url}/${id}`, "PATCH", details) : await sendJson(url, "POST", details);
      if (id) replace(service);
      else setServices((current) => [...current, service]);
      setForm(null);
      return id ? `${service.name} saved.` : `${service.name} added. Customers can book it now.`;
    });
  }

  function setActive(service: Service, isActive: boolean) {
    void run(async () => {
      replace((await sendJson(`${url}/${service.id}`, "PATCH", { isActive })).service);
      return isActive ? `Customers can book ${service.name} again.` : `${service.name} is hidden from customers.`;
    });
  }

  function remove(service: Service) {
    if (!window.confirm(`Delete ${service.name}? Past appointments stay, but will no longer show this service. To stop new bookings only, choose Hide instead.`)) return;
    void run(async () => {
      await sendJson(`${url}/${service.id}`, "DELETE");
      setServices((current) => current.filter((item) => item.id !== service.id));
      return `${service.name} deleted.`;
    });
  }

  const durations = form && !DURATIONS.includes(form.durationMinutes) ? [form.durationMinutes, ...DURATIONS] : DURATIONS;

  return (
    <>
      <PageHeader title="Services" description="What customers can book, how long it takes and what it costs.">
        <button type="button" onClick={() => setForm(form ? null : NEW_SERVICE)} className={primaryButton}>{form ? "Close form" : "+ Add service"}</button>
      </PageHeader>
      <Notice notice={notice} />

      {form && (
        <form onSubmit={save} className={`${cardClass} mb-6`}>
          <h2 className="text-lg font-semibold">{form.id ? "Edit service" : "New service"}</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className={labelClass}>Service name<input required maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Dental consultation" className={inputClass} /></label>
            <div className="grid grid-cols-2 gap-4">
              <label className={labelClass}>Duration<select value={form.durationMinutes} onChange={(event) => setForm({ ...form, durationMinutes: Number(event.target.value) })} className={inputClass}>{durations.map((value) => <option key={value} value={value}>{value} min</option>)}</select></label>
              <label className={labelClass}>Price (₹)<input required type="number" inputMode="decimal" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className={inputClass} /></label>
            </div>
            <label className={`${labelClass} md:col-span-2`}>Description (optional)<textarea rows={2} maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className={inputClass} /></label>
          </div>
          <button type="submit" disabled={saving} className={`mt-5 ${primaryButton}`}>{saving ? "Saving…" : "Save service"}</button>
        </form>
      )}

      {services.length === 0 ? <EmptyState title="No services yet">Add your first service so customers can book it.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2">
          {services.map((service) => (
            <article key={service.id} className={`${cardClass} flex flex-col`}>
              <div className="flex items-start justify-between gap-3"><h2 className="text-lg font-semibold">{service.name}</h2>{!service.is_active && <span className="rounded-full bg-[#fff3d9] px-3 py-1 text-xs font-bold text-[#6f4b0c]">Hidden</span>}</div>
              <p className="mt-1 text-sm font-semibold">{service.duration_minutes} min · ₹{Number(service.price).toLocaleString("en-IN")}</p>
              {service.description && <p className={`mt-2 text-sm ${mutedText}`}>{service.description}</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button type="button" disabled={saving} onClick={() => setForm({ id: service.id, name: service.name, description: service.description ?? "", durationMinutes: service.duration_minutes, price: String(service.price) })} className={secondaryButton}>Edit</button>
                <button type="button" disabled={saving} onClick={() => setActive(service, !service.is_active)} className={secondaryButton}>{service.is_active ? "Hide" : "Show"}</button>
                <button type="button" disabled={saving} onClick={() => remove(service)} className={`${secondaryButton} !text-[#9b3232]`}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
