"use client";

import { type FormEvent, useState } from "react";
import { Modal } from "@/components/dashboard/modal";
import { chipClass, inputClass, labelClass, mutedText, primaryButton, secondaryButton } from "@/components/dashboard/ui";
import { toLocal } from "@/lib/booking/availability";
import { formatDay, fromTimeInput, localToInstant } from "@/lib/calendar/dates";
import { formatTime } from "@/lib/format";
import type { BreakPlan } from "@/lib/my-day/day";
import { describeMissed } from "./my-day";

type Props = { url: string; timezone: string; today: string; hasCurrent: boolean; onClose: () => void; onSaved: (message: string) => void };

/** Choose a length, see whose visit changes, then confirm. Nothing is saved or sent before that. */
export function BreakDialog({ url, timezone, today, hasCurrent, onClose, onSaved }: Props) {
  const [minutes, setMinutes] = useState(30);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [from, setFrom] = useState("");
  const [give, setGive] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<BreakPlan | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const time = (value: string) => formatTime(value, timezone);

  async function send(body: object) {
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`${url}/break`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) setError(result.error ?? "Something went wrong. Please try again.");
      if (result.plan) setPlan(result.plan);
      return response.ok ? result : null;
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  function look(event: FormEvent) {
    event.preventDefault();
    const start = when === "later" ? localToInstant(today, fromTimeInput(from), timezone) : null;
    if (when === "later" && start === null) return setError("Choose when the break starts");
    setGive({});
    void send({ minutes, ...(start === null ? {} : { startAt: new Date(start).toISOString() }) });
  }

  function choose(visit: string, person: string) {
    const wanted = { ...give, [visit]: person };
    setGive(wanted);
    void send({ minutes, startAt: plan!.startAt, give: wanted });
  }

  async function confirm() {
    const result = await send({ minutes, startAt: plan!.startAt, give, plan: plan!.changes.map((change) => [change.id, change.from, change.to, change.staffId]) });
    if (result) onSaved(`Break from ${time(plan!.startAt)} to ${time(plan!.endAt)}. ${changed.length ? "Customers were told." : "Nobody had to move."}${describeMissed(result.notReached)}`);
  }

  const changed = plan?.changes.filter((change) => change.to !== change.from || give[change.id]) ?? [];

  return (
    <Modal title="Take a break" onClose={onClose}>
      {!plan ? (
        <form onSubmit={look} className="grid gap-5">
          <fieldset><legend className="mb-2 text-sm font-medium">How long?</legend>
            <div className="grid grid-cols-4 gap-2">{[15, 30, 45, 60].map((value) => <button key={value} type="button" aria-pressed={minutes === value} onClick={() => setMinutes(value)} className={`${chipClass(minutes === value)} justify-center !px-2`}>{value} min</button>)}</div>
          </fieldset>
          <fieldset><legend className="mb-2 text-sm font-medium">When?</legend>
            <div className="grid grid-cols-2 gap-2">{(["now", "later"] as const).map((value) => <button key={value} type="button" aria-pressed={when === value} onClick={() => setWhen(value)} className={`${chipClass(when === value)} justify-center`}>{value === "now" ? "Now" : "Later today"}</button>)}</div>
          </fieldset>
          {when === "later" && <label className={labelClass}>Starts at<input type="time" required value={from} onChange={(event) => setFrom(event.target.value)} className={inputClass} /></label>}
          {when === "now" && hasCurrent && <p className={`text-sm ${mutedText}`}>Someone is with you now. To finish first, choose Later today.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}.</p>}
          <button type="submit" disabled={saving} className={primaryButton}>{saving ? "Checking…" : "See who is affected"}</button>
        </form>
      ) : (
        <div className="grid gap-4">
          <p className="text-sm">From <strong>{time(plan.startAt)}</strong> to <strong>{time(plan.endAt)}</strong>. {plan.changes.length ? "These appointments change:" : "Nobody is booked then, so nothing changes."}</p>
          {plan.changes.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {plan.changes.map((change) => {
                const newDate = change.to && toLocal(change.to, timezone).date;
                return (
                  <li key={change.id} className="grid gap-2 p-3 text-sm">
                    <span className="flex flex-wrap items-baseline justify-between gap-2"><strong className="[overflow-wrap:anywhere]">{change.name}</strong>
                      <span className="tabular-nums">{!change.to ? "No free time found" : change.to === change.from ? `${time(change.from)}, no change of time` : <><s className={mutedText}>{time(change.from)}</s> {newDate !== today && `${formatDay(newDate!, { weekday: "short", day: "numeric", month: "short" })}, `}{time(change.to)}</>}</span>
                    </span>
                    {change.colleagues.length > 0 && (
                      <select aria-label={`Who sees ${change.name}`} disabled={saving} value={give[change.id] ?? ""} onChange={(event) => choose(change.id, event.target.value)} className={inputClass}>
                        <option value="">Stays with me</option>
                        {change.colleagues.map((person) => <option key={person.id} value={person.id}>{person.name} at {time(change.from)}</option>)}
                      </select>
                    )}
                    {change.ask && <span className={mutedText}>We ask whether this suits them, and hold the new time.</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {changed.length > 0 && <p className={`text-sm ${mutedText}`}>Everyone here gets a message when you confirm.</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}.</p>}
          <div className="flex flex-wrap gap-2"><button type="button" disabled={saving} onClick={confirm} className={`${primaryButton} flex-1`}>{saving ? "Saving…" : "Confirm break"}</button><button type="button" disabled={saving} onClick={() => { setPlan(null); setError(""); }} className={secondaryButton}>Back</button></div>
        </div>
      )}
    </Modal>
  );
}
