import { Check } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { BrandMark, brandClass } from "@/components/brand";
import { DaySheet } from "@/components/day-sheet";
import { buttonVariants } from "@/components/ui/button";
import { PLAN_KEYS, PLAN_OFFERS, PLANS, SETUP_FEE } from "@/lib/plans";
import { cn } from "@/lib/utils";

const WAYS_IN = [
  ["On WhatsApp", "Customers write to your own number. The AI receptionist offers times that are really free, books one, and can move or cancel it later."],
  ["On your booking page", "Share one link. Customers choose a service, a person and a time, on any phone, without an account."],
  ["At your desk", "Add walk-ins and phone calls in two taps. That time disappears everywhere else at once."],
];
const RULES = [
  ["Everyone keeps their own hours", "Each doctor or stylist has their own days. Two people can be booked at once, one person never twice."],
  ["Lunch, holidays, a morning off", "Add breaks and days off, or block an hour, and nobody can book it."],
  ["Fewer empty chairs", "Customers get a confirmation and a reminder, and can move their own appointment."],
  ["You decide how late is too late", "Set how many hours before a visit customers can still cancel or change it."],
];
const BUSINESSES = [
  ["Clinics and hospitals", "consultations, follow-ups, health check-ups"],
  ["Dental clinics", "check-ups, cleanings, a sudden toothache"],
  ["Salons", "haircuts, colour, hair spa, facials"],
  ["Real estate", "property visits and first meetings"],
  ["Any other service", "classes, consultations, repairs"],
];

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const heading = "text-4xl leading-[1.05] font-bold tracking-[-0.02em] sm:text-5xl";

export default function Home() {
  return (
    <main className="overflow-x-clip">
      <header className={cn(wrap, "flex h-20 items-center justify-between gap-6")}>
        <Link href="/" className={brandClass}><BrandMark /> appointly</Link>
        <nav aria-label="Website" className="hidden gap-8 text-sm font-medium md:flex">
          <a href="#how-it-works" className="hover:text-primary">How it works</a><a href="#features" className="hover:text-primary">Features</a><a href="#pricing" className="hover:text-primary">Pricing</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonVariants({ variant: "ghost" })}>Log in</Link>
          <Link href="/signup" className={cn(buttonVariants(), "max-sm:hidden")}>Get started</Link>
        </div>
      </header>

      <section className={cn(wrap, "grid items-center gap-12 pt-8 pb-20 sm:pt-14 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:pb-28")}>
        <div>
          <h1 className="text-[clamp(2.9rem,6.2vw,4.9rem)] leading-[0.95] font-extrabold tracking-[-0.035em]">The appointment book that answers for you</h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-muted-foreground">While you are with one customer, Appointly books the next. For clinics, salons and every business that runs on appointments.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/signup" className={buttonVariants({ size: "lg" })}>Book a free demo</Link>
            <a href="#pricing" className={buttonVariants({ size: "lg", variant: "outline" })}>See prices</a>
          </div>
        </div>
        <DaySheet />
      </section>

      <section id="how-it-works" className="border-y border-border bg-card py-20 sm:py-24">
        <div className={wrap}>
          <h2 className={cn(heading, "max-w-xl")}>Three ways in, one calendar</h2>
          <dl className="mt-12 grid gap-10 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
            {WAYS_IN.map(([title, text]) => <div key={title} className="md:px-8 md:first:pl-0 md:last:pr-0"><dt className="font-heading text-2xl font-semibold">{title}</dt><dd className="mt-3 leading-relaxed text-muted-foreground">{text}</dd></div>)}
          </dl>
        </div>
      </section>

      <section id="features" className={cn(wrap, "grid gap-12 py-20 sm:py-28 lg:grid-cols-[1fr_1.5fr]")}>
        <h2 className={heading}>It follows your rules, not the other way round</h2>
        <dl className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
          {RULES.map(([title, text]) => <div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-2 leading-relaxed text-muted-foreground">{text}</dd></div>)}
        </dl>
      </section>

      <section id="solutions" className="bg-accent-foreground py-20 text-white sm:py-24">
        <div className={wrap}>
          <h2 className={cn(heading, "max-w-2xl")}>It knows what your business books</h2>
          <p className="mt-5 max-w-xl leading-relaxed text-white/80">Tell it what you do, and the receptionist sticks to it. A salon won’t book a headache.</p>
          <ul className="mt-12 border-t border-white/20">
            {BUSINESSES.map(([name, books]) => <li key={name} className="flex flex-col gap-1 border-b border-white/20 py-4 sm:flex-row sm:items-baseline sm:gap-8"><span className="font-heading text-2xl font-semibold sm:w-72">{name}</span><span className="text-white/80">{books}</span></li>)}
          </ul>
        </div>
      </section>

      <section id="tour" className={cn(wrap, "pt-20 sm:pt-28")}>
        <h2 className={heading}>See it in one minute</h2>
        <p className="mt-4 text-lg text-muted-foreground">A booking on WhatsApp, the reminders, and a doctor&apos;s day. The names are samples.</p>
        <video controls playsInline preload="none" poster="/tour.jpg" width={1600} height={900} aria-label="Tour of Appointly" className="mt-8 aspect-video h-auto w-full rounded-xl border border-border bg-accent-foreground">
          <source src="/tour.mp4" type="video/mp4" />
          <track kind="captions" src="/tour.vtt" srcLang="en" label="English" />
        </video>
      </section>

      <section id="pricing" className={cn(wrap, "py-20 sm:py-28")}>
        <h2 className={heading}>One monthly price</h2>
        <p className="mt-4 max-w-xl leading-relaxed text-muted-foreground">No commission and no charge per booking. Pay yearly and get two months free.</p>
        <div className="mt-12 grid overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-3">
          {PLAN_KEYS.map((key) => {
            const offer = PLAN_OFFERS[key];
            const best = key === "ai";
            return (
              <div key={key} className={cn("flex flex-col p-7 not-first:border-t not-first:border-border sm:p-8 lg:not-first:border-t-0 lg:not-first:border-l", best && "bg-accent")}>
                <h3 className="text-2xl font-bold">{PLANS[key].name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{offer.note}</p>
                <p className="price mt-7 font-heading text-5xl font-bold tracking-[-0.03em] tabular-nums">{rupees(offer.monthly)}<span className="ml-1.5 font-sans text-sm font-normal tracking-normal text-muted-foreground">a month</span></p>
                <p className="mt-2 text-sm text-muted-foreground">or {rupees(offer.yearly)} a year</p>
                <Link href={`/signup?plan=${key}`} className={cn(buttonVariants({ size: "lg", variant: best ? "default" : "outline" }), "mt-7")}>Choose {PLANS[key].name}</Link>
                <ul className="mt-7 grid gap-3 text-sm">{offer.features.map((feature) => <li key={feature} className="flex gap-2.5"><Check aria-hidden weight="bold" className="mt-0.5 size-4 shrink-0 text-primary" /> {feature}</li>)}</ul>
              </div>
            );
          })}
        </div>
        <p className="mt-7 max-w-3xl text-sm leading-relaxed text-muted-foreground">Prices are for one business, with as many doctors or staff as you need. One-time setup: {rupees(SETUP_FEE)}. WhatsApp and SMS charges, and GST where it applies, are extra. We agree everything with you before you pay.</p>
      </section>

      <footer className="border-t border-border bg-card">
        <div className={cn(wrap, "flex flex-wrap items-center justify-between gap-x-10 gap-y-6 py-10 text-sm")}>
          <Link href="/" className={brandClass}><BrandMark /> appointly</Link>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-3 font-medium"><Link href="/login" className="hover:text-primary">Login</Link><a href="#pricing" className="hover:text-primary">Pricing</a><Link href="/privacy" className="hover:text-primary">Privacy</Link><Link href="/terms" className="hover:text-primary">Terms</Link></nav>
          <p className="w-full text-muted-foreground">© 2026 Appointly</p>
        </div>
      </footer>
    </main>
  );
}
