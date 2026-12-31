"use client";

import { Badge } from "@/components/ui/badge";
import { type FormEvent, useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { cardClass, dangerButton, EmptyState, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, PageHeader, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { type BusinessType, COMMON_SERVICES } from "@/lib/booking/business-type";

type Service = { id: string; name: string; description: string | null; duration_minutes: number; price: number; is_active: boolean };
type Form = { id: string | null; name: string; description: string; durationMinutes: number; price: string };

const NEW_SERVICE: Form = { id: null, name: "", description: "", durationMinutes: 30, price: "" };
const DURATIONS = [15, 30, 45, 60, 90, 120];

export default function ServicesClient({ businessId, type, initialServices }: { businessId: string; type: BusinessType; initialServices: Service[] }) {
  const [services, setServices] = useState(initialServices);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [showCommon, setShowCommon] = useState(false);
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

  /** Adds the usual services for this type of business, and hides the others if asked. Nothing is deleted. */
  function addCommon(hideOthers: boolean) {
    setShowCommon(false);
    void run(async () => {
      const common = COMMON_SERVICES[type];
      const isCommon = (service: Service) => common.some((item) => item.name.toLowerCase() === service.name.toLowerCase());
      for (const item of common) {
        const existing = services.find((service) => service.name.toLowerCase() === item.name.toLowerCase());
        if (existing?.is_active) continue;
        if (existing) replace((await sendJson(`${url}/${existing.id}`, "PATCH", { isActive: true })).service);
        else {
          const { service } = await sendJson(url, "POST", { ...item, description: "", price: 0 });
          setServices((current) => [...current, service]);
        }
      }
      for (const service of hideOthers ? services.filter((item) => item.is_active && !isCommon(item)) : []) {
        replace((await sendJson(`${url}/${service.id}`, "PATCH", { isActive: false })).service);
      }
      return "Services updated. Edit each one to set your own price and duration.";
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
        {COMMON_SERVICES[type].length > 0 && <button type="button" disabled={saving} onClick={() => setShowCommon(true)} className={secondaryButton}>Use common services</button>}
        <button type="button" onClick={() => setForm(form ? null : NEW_SERVICE)} className={primaryButton}>{form ? "Close form" : "+ Add service"}</button>
      </PageHeader>
      <Notice notice={notice} />
      {showCommon && (
        <Modal title={`Common services: ${type}`} onClose={() => setShowCommon(false)}>
          <ul className="grid gap-2 text-sm">{COMMON_SERVICES[type].map((item) => <li key={item.name} className="flex justify-between gap-3 rounded-xl bg-muted px-4 py-3"><span className="font-semibold">{item.name}</span><span>{item.durationMinutes} min</span></li>)}</ul>
          <p className={`mt-4 text-sm ${mutedText}`}>They are added without a price. Hiding your other services keeps them, so you can show them again.</p>
          <div className="mt-5 grid gap-2">
            {services.some((service) => service.is_active) && <button type="button" onClick={() => addCommon(true)} className={primaryButton}>Add these and hide my others</button>}
            <button type="button" onClick={() => addCommon(false)} className={services.some((service) => service.is_active) ? secondaryButton : primaryButton}>Add these</button>
          </div>
        </Modal>
      )}

      {form && (
        <form onSubmit={save} className={`${cardClass} mb-6`}>
          <h2 className="text-xl font-semibold">{form.id ? "Edit service" : "New service"}</h2>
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
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
          {services.map((service) => (
            <article key={service.id} className={`${cardClass} flex flex-col`}>
              <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-semibold">{service.name}</h2>{!service.is_active && <Badge variant="warning">Hidden</Badge>}</div>
              <p className="mt-1 text-sm font-semibold">{service.duration_minutes} min · {Number(service.price) > 0 ? `₹${Number(service.price).toLocaleString("en-IN")}` : "No price"}</p>
              {service.description && <p className={`mt-2 text-sm ${mutedText}`}>{service.description}</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button type="button" disabled={saving} onClick={() => setForm({ id: service.id, name: service.name, description: service.description ?? "", durationMinutes: service.duration_minutes, price: String(service.price) })} className={secondaryButton}>Edit</button>
                <button type="button" disabled={saving} onClick={() => setActive(service, !service.is_active)} className={secondaryButton}>{service.is_active ? "Hide" : "Show"}</button>
                <button type="button" disabled={saving} onClick={() => remove(service)} className={dangerButton}>Delete</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
