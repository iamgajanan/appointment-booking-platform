"use client";

import { Badge } from "@/components/ui/badge";
import { type FormEvent, useState } from "react";
import { createDays, type Day, type DbHour, HoursEditor, toHours } from "@/components/dashboard/hours-editor";
import { Modal } from "@/components/dashboard/modal";
import { cardClass, dangerButton, EmptyState, failure, inputClass, labelClass, mutedText, Notice, type NoticeState, PageHeader, primaryButton, secondaryButton, sendJson } from "@/components/dashboard/ui";
import { MAX_STAFF_NAME_LENGTH, type StaffHour, type StaffMember } from "@/lib/booking/staff";

type Member = StaffMember & { is_active: boolean; login_email: string | null };
type Props = { businessId: string; word: string; example: string; initialStaff: Member[]; initialHours: StaffHour[]; openingHours: DbHour[] };
type Form = { id: string | null; name: string; role: string; ownHours: boolean; days: Day[] };

export default function TeamClient({ businessId, word, example, initialStaff, initialHours, openingHours }: Props) {
  const [staff, setStaff] = useState(initialStaff);
  const [hours, setHours] = useState(initialHours);
  const [form, setForm] = useState<Form | null>(null);
  const [loginFor, setLoginFor] = useState<Member | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const url = `/api/businesses/${businessId}/staff`;
  const hoursOf = (id: string) => hours.filter((hour) => hour.staff_id === id);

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

  function replace(member: Member) {
    setStaff((current) => (current.some((item) => item.id === member.id) ? current.map((item) => (item.id === member.id ? member : item)) : [...current, member]));
  }

  function edit(member?: Member) {
    const own = member ? hoursOf(member.id) : [];
    setNotice(null);
    setForm({ id: member?.id ?? null, name: member?.name ?? "", role: member?.role ?? "", ownHours: own.length > 0, days: createDays(own.length ? own : openingHours) });
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    void run(async () => {
      const details = { name: form.name, role: form.role };
      const week = form.ownHours ? toHours(form.days) : null;
      const added = form.id ? null : await sendJson(url, "POST", details);
      const id: string = form.id ?? added.staff.id;
      if (added) {
        replace(added.staff);
        // If saving the hours fails, trying again must not add the same person twice.
        setForm({ ...form, id });
      }
      if (form.id || week) {
        replace((await sendJson(`${url}/${id}`, "PATCH", { ...details, hours: week })).staff);
        setHours((current) => [...current.filter((hour) => hour.staff_id !== id), ...(week ?? []).map((hour) => ({ staff_id: id, day_of_week: hour.dayOfWeek, start_time: hour.startTime, end_time: hour.endTime }))]);
      }
      setForm(null);
      const moved = added?.assigned ? ` ${added.assigned} upcoming ${added.assigned === 1 ? "booking is" : "bookings are"} now with them.` : "";
      return `${form.name.trim()} ${added ? "added. Customers can book them now" : "saved"}.${moved}`;
    });
  }

  function setActive(member: Member, isActive: boolean) {
    void run(async () => {
      replace((await sendJson(`${url}/${member.id}`, "PATCH", { isActive })).staff);
      return isActive ? `Customers can book ${member.name} again.` : `${member.name} is hidden from customers. Bookings already made stay.`;
    });
  }

  function giveLogin(event: FormEvent) {
    event.preventDefault();
    if (!loginFor) return;
    void run(async () => {
      const { loginEmail, emailSent } = await sendJson(`${url}/${loginFor.id}/login`, "POST", { email });
      replace({ ...loginFor, login_email: loginEmail });
      setLoginFor(null);
      return emailSent ? `${loginFor.name} gets an email at ${loginEmail} to sign in. They see only their own day.` : `${loginFor.name} has a login, but the email could not be sent. Ask them to choose "Forgot password?" on the login page.`;
    });
  }

  function removeLogin(member: Member) {
    if (!window.confirm(`Remove ${member.name}'s login? They can no longer see their day.`)) return;
    void run(async () => {
      await sendJson(`${url}/${member.id}/login`, "DELETE");
      replace({ ...member, login_email: null });
      setLoginFor(null);
      return `${member.name} can no longer sign in to your business.`;
    });
  }

  function remove(member: Member) {
    if (!window.confirm(`Delete ${member.name}? This can't be undone.`)) return;
    void run(async () => {
      await sendJson(`${url}/${member.id}`, "DELETE");
      setStaff((current) => current.filter((item) => item.id !== member.id));
      return `${member.name} deleted.`;
    });
  }

  function describeDays(id: string) {
    const days = createDays(hoursOf(id)).filter((day) => day.periods.length).map((day) => day.name.slice(0, 3));
    return days.length ? `Works ${days.join(", ")}` : "Works all opening hours";
  }

  return (
    <>
      <PageHeader title="Team" description={`Each ${word} has their own calendar, so customers can book two people at the same time.`}>
        <button type="button" onClick={() => edit()} className={primaryButton}>+ Add {word}</button>
      </PageHeader>
      {!form && !loginFor && <Notice notice={notice} />}

      {staff.length === 0 ? <EmptyState title="Nobody here yet">Add the owner&apos;s name in Business profile, then add everyone else customers can choose.</EmptyState> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4">
          {staff.map((member) => (
            <article key={member.id} className={`${cardClass} flex flex-col`}>
              <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-semibold">{member.name}</h2><span className="flex gap-1.5">{member.is_owner && <Badge variant="secondary">Owner</Badge>}{!member.is_active && <Badge variant="warning">Hidden</Badge>}</span></div>
              {member.role && <p className="mt-1 text-sm font-semibold">{member.role}</p>}
              <p className={`mt-1 text-sm ${mutedText}`}>{describeDays(member.id)}</p>
              {!member.is_owner && <p className={`mt-1 text-sm break-all ${mutedText}`}>{member.login_email ? `Signs in as ${member.login_email}` : "No login yet"}</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <button type="button" disabled={saving} onClick={() => edit(member)} className={secondaryButton}>Edit</button>
                <button type="button" disabled={saving} onClick={() => setActive(member, !member.is_active)} className={secondaryButton}>{member.is_active ? "Hide" : "Show"}</button>
                {!member.is_owner && <button type="button" disabled={saving} onClick={() => { setNotice(null); setEmail(member.login_email ?? ""); setLoginFor(member); }} className={secondaryButton}>{member.login_email ? "Login" : "Give login"}</button>}
                {!member.is_owner && <button type="button" disabled={saving} onClick={() => remove(member)} className={dangerButton}>Delete</button>}
              </div>
            </article>
          ))}
        </div>
      )}

      {loginFor && (
        <Modal title={`Login for ${loginFor.name}`} onClose={() => setLoginFor(null)}>
          <form onSubmit={giveLogin} className="grid gap-4">
            <p className="text-sm">They see their own appointments, start and finish them, take breaks and say when they run late. They cannot see anyone else&apos;s, or your settings.</p>
            <label className={labelClass}>Email address<input type="email" required maxLength={254} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} /></label>
            <div className="[&>p]:mb-0"><Notice notice={notice} /></div>
            <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Sending…" : loginFor.login_email ? "Send the link again" : "Send login link"}</button>
            {loginFor.login_email && <button type="button" disabled={saving} onClick={() => removeLogin(loginFor)} className={dangerButton}>Remove login</button>}
          </form>
        </Modal>
      )}

      {form && (
        <Modal title={form.id ? `Edit ${word}` : `Add ${word}`} onClose={() => setForm(null)}>
          <form onSubmit={save} className="grid gap-4">
            <label className={labelClass}>Name<input required maxLength={MAX_STAFF_NAME_LENGTH} autoComplete="off" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={example} className={inputClass} /></label>
            <label className={labelClass}>Role (optional, customers see it)<input maxLength={MAX_STAFF_NAME_LENGTH} autoComplete="off" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} className={inputClass} /></label>
            <fieldset className="grid gap-2 text-sm">
              <legend className="mb-2 text-xs font-bold text-muted-foreground">Working hours</legend>
              <label className="flex items-center gap-3 py-1"><input type="radio" name="hours" checked={!form.ownHours} onChange={() => setForm({ ...form, ownHours: false })} className="h-5 w-5 accent-primary" /> All opening hours</label>
              <label className="flex items-center gap-3 py-1"><input type="radio" name="hours" checked={form.ownHours} onChange={() => setForm({ ...form, ownHours: true })} className="h-5 w-5 accent-primary" /> Own days and hours</label>
            </fieldset>
            {form.ownHours && (
              <>
                <p className={`text-xs ${mutedText}`}>Remove the days they don&apos;t work. Customers can book only while you are also open.</p>
                <HoursEditor days={form.days} onChange={(days) => setForm({ ...form, days })} columns="" />
              </>
            )}
            <div className="[&>p]:mb-0"><Notice notice={notice} /></div>
            <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : "Save"}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
