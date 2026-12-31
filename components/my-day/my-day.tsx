"use client";

import { CaretLeft, CaretRight, Coffee, HourglassMedium, Phone } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { cardClass, chipClass, EmptyState, failure, mutedText, Notice, type NoticeState, primaryButton, secondaryButton, sendJson, smallButton } from "@/components/dashboard/ui";
import { Modal } from "@/components/dashboard/modal";
import { Badge } from "@/components/ui/badge";
import { addDays, formatDay } from "@/lib/calendar/dates";
import { formatTime } from "@/lib/format";
import type { MyDay, MyVisit } from "@/lib/my-day/day";
import { cn } from "@/lib/utils";
import { BreakDialog } from "./break-dialog";

const REFRESH_MS = 30_000;
const MINUTE = 60_000;
const clock = () => Date.now();
type Props = { staffId: string; name: string; timezone: string; initialDay: MyDay; initialNow: number };
export type Missed = { name: string; phone: string | null };

/** Who we could not message, so that someone calls them. */
export function describeMissed(people: Missed[]) {
  return people.length ? ` We could not message ${people.map((person) => (person.phone ? `${person.name} (${person.phone})` : person.name)).join(", ")}, so please call.` : "";
}

export function MyDayClient({ staffId, name, timezone, initialDay, initialNow }: Props) {
  const url = `/api/my-day/${staffId}`;
  const [day, setDay] = useState(initialDay);
  const [date, setDate] = useState(initialDay.date);
  const [now, setNow] = useState(initialNow);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<"break" | "late" | null>(null);

  async function load(wanted = date) {
    const response = await fetch(`${url}?date=${wanted}`);
    if (response.ok) setDay(await response.json());
    setNow(clock());
  }

  useEffect(() => {
    // New bookings appear by themselves. The clock moves on even when loading fails.
    const timer = setInterval(async () => {
      setNow(clock());
      if (document.hidden) return;
      const response = await fetch(`${url}?date=${date}`).catch(() => null);
      if (response?.ok) setDay(await response.json());
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [url, date]);

  async function run(action: () => Promise<string>) {
    setSaving(true);
    setNotice(null);
    try {
      const text = await action();
      await load();
      setNotice(text ? { text, failed: false } : null);
      return true;
    } catch (error) {
      setNotice(failure(error));
      return false;
    } finally {
      setSaving(false);
    }
  }

  const act = (visit: MyVisit, action: string, done = "") => void run(async () => { await sendJson(`${url}/visits/${visit.id}`, "PATCH", { action }); return done; });
  const show = (wanted: string) => { setDate(wanted); setNotice(null); void load(wanted); };
  const time = (value: string) => formatTime(value, timezone);

  const isToday = date === day.today && day.date === date;
  const current = day.visits.filter((visit) => visit.state === "now");
  const waiting = day.visits.filter((visit) => visit.state === "waiting");
  const closed = day.visits.filter((visit) => visit.state === "done" || visit.state === "missed");
  const resting = isToday ? day.breaks.find((item) => item.own && Date.parse(item.start_at) <= now && Date.parse(item.end_at) > now) : undefined;
  const planned = isToday ? day.breaks.find((item) => item.own && Date.parse(item.start_at) > now) : undefined;
  const [next, ...later] = waiting;

  const call = (visit: MyVisit, className = smallButton) => visit.phone && <a href={`tel:${visit.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${visit.name}`} className={className}><Phone aria-hidden size={18} /> Call</a>;
  const labels = (visit: MyVisit) => (
    <>
      {visit.expectedAt && <Badge variant="info">Told to come at {time(visit.expectedAt)}</Badge>}
      {visit.movedFrom && !visit.awaitingReply && <Badge variant="secondary">Moved from {time(visit.movedFrom)}</Badge>}
      {visit.awaitingReply && <Badge variant="warning">Waiting for their yes</Badge>}
      {isToday && Date.parse(visit.start_at) < now && <Badge variant="destructive">{Math.max(1, Math.round((now - Date.parse(visit.start_at)) / MINUTE))} min late</Badge>}
    </>
  );
  const closers = (visit: MyVisit) => (
    <>
      {visit.awaitingReply && <button type="button" disabled={saving} onClick={() => act(visit, "agreed", `${visit.name} agreed to the new time.`)} className={smallButton}>They said yes</button>}
      <button type="button" disabled={saving} onClick={() => act(visit, "missed", `${visit.name} is marked as not come.`)} className={smallButton}>Didn&apos;t come</button>
    </>
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.02em] sm:text-4xl">{name}&apos;s day</h1>
          <p className={`mt-1.5 text-sm ${mutedText}`}>{waiting.length} to go, {closed.filter((visit) => visit.state === "done").length} done</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous day" onClick={() => show(addDays(date, -1))} className="grid size-11 place-items-center rounded-lg border border-input bg-card hover:bg-muted"><CaretLeft aria-hidden /></button>
          <button type="button" onClick={() => show(day.today)} className={cn(secondaryButton, "min-w-32")}>{date === day.today ? "Today" : formatDay(date, { weekday: "short", day: "numeric", month: "short" })}</button>
          <button type="button" aria-label="Next day" onClick={() => show(addDays(date, 1))} className="grid size-11 place-items-center rounded-lg border border-input bg-card hover:bg-muted"><CaretRight aria-hidden /></button>
        </div>
      </div>
      <Notice notice={notice} />

      {isToday && (resting ? (
        <section aria-label="Break" className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-warning p-5 text-warning-foreground">
          <p className="font-heading text-2xl font-semibold">On a break until {time(resting.end_at)}</p>
          <button type="button" disabled={saving} onClick={() => void run(async () => { await sendJson(`${url}/break`, "DELETE"); return "Welcome back. This time is open for bookings again."; })} className={primaryButton}>I&apos;m back</button>
        </section>
      ) : (
        <div className="mb-5 grid grid-cols-2 gap-2 sm:flex">
          <button type="button" onClick={() => setDialog("break")} className={secondaryButton}><Coffee aria-hidden /> Take a break</button>
          <button type="button" onClick={() => setDialog("late")} className={secondaryButton}><HourglassMedium aria-hidden /> Running late</button>
        </div>
      ))}
      {planned && !resting && (
        <p className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          {planned.reason ?? "Break"}, {time(planned.start_at)} to {time(planned.end_at)}
          <button type="button" disabled={saving} onClick={() => void run(async () => { await sendJson(`${url}/break`, "DELETE"); return "Break removed. Appointments that moved keep their new time."; })} className={smallButton}>Remove</button>
        </p>
      )}

      {day.visits.length === 0 ? <EmptyState title={isToday ? "Nobody booked today" : "Nobody booked"}>New appointments appear here by themselves.</EmptyState> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="grid gap-5">
            {current.map((visit) => (
              <section key={visit.id} aria-label="Now" className="rounded-xl bg-accent-foreground p-6 text-white">
                <p className="text-sm text-white/80">Now, since {time(visit.startedAt!)}</p>
                <p className="mt-1 font-heading text-4xl leading-none font-bold [overflow-wrap:anywhere]">{visit.name}</p>
                <p className="mt-2">{visit.what}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <button type="button" disabled={saving} onClick={() => act(visit, "done")} className="inline-flex min-h-12 flex-1 items-center justify-center rounded-lg bg-marigold px-6 font-semibold text-foreground hover:brightness-95 disabled:opacity-50">Done</button>
                  <button type="button" disabled={saving} onClick={() => act(visit, "undo")} className="min-h-12 rounded-lg border border-white/40 px-4 text-sm font-semibold hover:bg-white/10 disabled:opacity-50">Not started</button>
                </div>
              </section>
            ))}
            {next && (
              <section aria-label="Next" className={cardClass}>
                <p className={`text-sm ${mutedText}`}>{isToday ? "Next" : "First"}, {time(next.start_at)} to {time(next.end_at)}</p>
                <p className="mt-1 font-heading text-3xl leading-tight font-bold [overflow-wrap:anywhere]">{next.name}</p>
                <p className="mt-1">{next.what}</p>
                <div className="mt-3 flex flex-wrap gap-1.5 empty:hidden">{labels(next)}</div>
                <div className="mt-5 flex flex-wrap gap-2">
                  {isToday && <button type="button" disabled={saving} onClick={() => act(next, "start")} className={cn(primaryButton, "flex-1")}>Start</button>}
                  {call(next, secondaryButton)}
                  {isToday && closers(next)}
                </div>
              </section>
            )}
            {!next && !current.length && <section className={cardClass}><p className="font-heading text-2xl font-semibold">All done</p><p className={`mt-1 text-sm ${mutedText}`}>Nobody else is waiting{isToday ? " today" : ""}.</p></section>}
          </div>

          <section aria-labelledby="queue" className={cardClass}>
            <h2 id="queue" className="text-2xl font-semibold">After that</h2>
            {later.length === 0 ? <p className={`mt-2 text-sm ${mutedText}`}>Nobody else.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {later.map((visit) => (
                  <li key={visit.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <span className="w-20 text-sm font-semibold tabular-nums">{time(visit.start_at)}</span>
                    <span className="min-w-32 flex-1 text-sm"><strong className="block font-semibold [overflow-wrap:anywhere]">{visit.name}</strong><span className={mutedText}>{visit.what}</span><span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{labels(visit)}</span></span>
                    <span className="flex flex-wrap gap-1.5">
                      {isToday && <button type="button" disabled={saving} aria-label={`Start ${visit.name}`} onClick={() => act(visit, "start")} className={smallButton}>Start</button>}
                      {isToday && (visit.awaitingReply || Date.parse(visit.start_at) < now) ? closers(visit) : call(visit)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {closed.length > 0 && (
              <details className="mt-4 border-t border-border pt-3">
                <summary className="min-h-10 py-2 text-sm font-semibold">Finished ({closed.length})</summary>
                <ul className="divide-y divide-border">
                  {closed.map((visit) => (
                    <li key={visit.id} className="flex items-center gap-4 py-2 text-sm">
                      <span className="w-20 tabular-nums">{time(visit.start_at)}</span><span className="min-w-0 flex-1 truncate">{visit.name}</span>
                      {visit.state === "missed" && <Badge variant="warning">Didn&apos;t come</Badge>}
                      {isToday && <button type="button" disabled={saving} aria-label={`Undo ${visit.name}`} onClick={() => act(visit, "undo")} className={smallButton}>Undo</button>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>
      )}

      {dialog === "break" && <BreakDialog url={url} timezone={timezone} today={day.today} hasCurrent={current.length > 0} onClose={() => setDialog(null)} onSaved={(text) => { setDialog(null); void run(async () => text); }} />}
      {dialog === "late" && (
        <Modal title="Running late" onClose={() => setDialog(null)}>
          <p className="text-sm">Customers of the next two hours get a message to come a little later. Their bookings stay as they are.</p>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {[10, 20, 30].map((minutes) => (
              <button key={minutes} type="button" disabled={saving} className={cn(chipClass(false), "justify-center")} onClick={() => void run(async () => {
                const { told, notReached } = await sendJson(`${url}/late`, "POST", { minutes });
                return told || notReached.length ? `${told} ${told === 1 ? "customer was" : "customers were"} told.${describeMissed(notReached)}` : "Nobody is booked in the next two hours, so there was no one to tell.";
              }).finally(() => setDialog(null))}>{minutes} min</button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
