import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal-page";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use — Appointly",
  description: "The terms for booking with Appointly and for running a business on it.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro="These terms apply when you use Appointly, whether you are booking an appointment or running a business account. By using it, you agree to them."
    >
      <h2>What Appointly does</h2>
      <p>Appointly lets businesses publish available times and lets customers book them. We provide the booking tool only. The business you book with provides the service, sets its prices, and is responsible for the appointment itself.</p>
      <p><strong>Don&apos;t use Appointly for emergencies.</strong> In a medical or other emergency, call your local emergency number.</p>

      <h2>If you book an appointment</h2>
      <ul>
        <li>Give correct contact details, and book only for yourself or someone who has asked you to</li>
        <li>Cancel or reschedule in good time. Each business sets how late you can do this online</li>
        <li>Ask the business about its prices, payments, refunds and missed appointments</li>
      </ul>

      <h2>If you have a business account</h2>
      <ul>
        <li>Keep your services, prices and opening hours accurate, and honour the bookings you accept</li>
        <li>Keep your password private. You are responsible for what happens in your account</li>
        <li>Use customer details only to provide your service, and follow the privacy laws that apply to you</li>
        <li>Check that you may use Appointly for your profession, especially if you handle health information</li>
      </ul>

      <h2>What isn&apos;t allowed</h2>
      <p>Don&apos;t break the law, make fake bookings, send spam, try to reach other people&apos;s data, or overload or interfere with the service. We may limit or close accounts that do.</p>

      <h2>Price</h2>
      <p>Plans and prices are on our <Link href="/#pricing">website</Link>. We agree the plan, the setup fee and any extra charges with you before you pay. If a price changes, we tell you before it applies to you.</p>

      <h2>Availability</h2>
      <p>Appointly is an early version. We work to keep it running, but it may sometimes be unavailable, have faults, or lose data, and emails and reminders can be late or fail to arrive. Don&apos;t rely on a reminder as your only record of an appointment.</p>
      <p>As far as the law allows, we provide Appointly as it is, without guarantees, and we are not responsible for indirect losses or for the services that businesses provide. Nothing here limits rights that the law says can&apos;t be limited.</p>

      <h2>Ending your use</h2>
      <p>You can stop using Appointly at any time. To close a business account and delete its information, email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>

      <h2>Other things to know</h2>
      <p>Our <Link href="/privacy">privacy policy</Link> explains how we handle personal information. The laws of India apply to these terms. If we change them, we will update the date at the top. If a change matters to business accounts, we will tell them by email.</p>
      <p>Questions: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
